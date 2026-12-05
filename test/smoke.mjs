import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(here, '..', 'server', 'main.cjs');

class Client {
  constructor(defaultFraming) {
    this.defaultFraming = defaultFraming;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    this.child = spawn(process.execPath, [serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.stderr.on('data', (chunk) => {
      this.stderr += chunk.toString();
    });
    this.child.stdout.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
  }

  send(method, params, framing = this.defaultFraming) {
    const id = this.nextId++;
    const message = { jsonrpc: '2.0', id, method, params: params || {} };
    const body = JSON.stringify(message);
    if (framing === 'newline') {
      this.child.stdin.write(body + '\n');
    } else {
      this.child.stdin.write(
        'Content-Length: ' + Buffer.byteLength(body, 'utf8') + '\r\n\r\n' + body
      );
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('timeout waiting for ' + method + '. stderr: ' + this.stderr));
      }, 5000);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      });
    });
  }

  drain() {
    for (;;) {
      if (this.buffer.length === 0) return;

      const head = this.buffer.subarray(0, Math.min(this.buffer.length, 16)).toString('ascii');
      let body = null;

      if (/^content-length:/i.test(head)) {
        const headerEnd = this.buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const header = this.buffer.subarray(0, headerEnd).toString('ascii');
        const match = /Content-Length:\s*(\d+)/i.exec(header);
        if (!match) throw new Error('missing Content-Length in ' + header);
        const length = Number(match[1]);
        const start = headerEnd + 4;
        if (this.buffer.length < start + length) return;
        body = this.buffer.subarray(start, start + length).toString('utf8');
        this.buffer = this.buffer.subarray(start + length);
      } else if (/^\s*\{/.test(head)) {
        const newline = this.buffer.indexOf('\n');
        if (newline === -1) return;
        body = this.buffer.subarray(0, newline).toString('utf8').trim();
        this.buffer = this.buffer.subarray(newline + 1);
      } else {
        return;
      }

      if (!body) continue;
      const message = JSON.parse(body);
      const resolve = this.pending.get(message.id);
      if (!resolve) throw new Error('response for unknown id: ' + body);
      this.pending.delete(message.id);
      resolve(message);
    }
  }

  stop() {
    this.child.stdin.end();
    this.child.kill('SIGTERM');
  }
}

async function exercise(firstFraming, protocol, secondFraming) {
  const client = new Client(firstFraming);
  try {
    const init = await client.send(
      'initialize',
      {
        protocolVersion: protocol,
        capabilities: {},
        clientInfo: { name: 'smoke', version: '0.0.0' },
      },
      firstFraming
    );
    assert.equal(init.serverInfo.name, 'hello');
    assert.equal(init.protocolVersion, protocol);

    const listed = await client.send('tools/list', {}, secondFraming);
    assert.equal(listed.tools.length, 1);
    assert.equal(listed.tools[0].name, 'hello_greet');

    const called = await client.send(
      'tools/call',
      { name: 'hello_greet', arguments: { name: 'Ada' } },
      secondFraming
    );
    assert.equal(called.content[0].text, 'Hello, Ada.');

    const bad = await client.send(
      'tools/call',
      { name: 'hello_greet', arguments: { name: '' } },
      secondFraming
    );
    assert.equal(bad.isError, true);

    console.log('ok: ' + firstFraming + ' then ' + secondFraming + ', ' + protocol);
  } finally {
    client.stop();
  }
}

await exercise('content-length', '2025-11-25', 'content-length');
await exercise('newline', '2026-07-28', 'newline');
await exercise('content-length', '2026-07-28', 'newline');
await exercise('newline', '2025-11-25', 'content-length');
console.log('ok: both framings, both protocols and mixed framing');
