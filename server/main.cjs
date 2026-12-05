#!/usr/bin/env node
'use strict';

/*
 * A Minotauris extension process.
 *
 * The host starts this file over stdio and speaks MCP. Two framings are in
 * use: newline-delimited JSON for 2026-07-28 servers, and Content-Length in
 * bytes for 2025-11-25 servers. Framing is detected on every message, and the
 * reply uses the framing of the request it answers.
 *
 * stdout is the wire. Nothing else may be written there. Logs go to stderr.
 */

const SERVER_INFO = { name: 'hello', version: '0.1.0' };
const PROTOCOL_VERSION = '2025-11-25';
const SUPPORTED_PROTOCOLS = new Set(['2026-07-28', '2025-11-25']);

const TOOLS = [
  {
    name: 'hello_greet',
    description: 'Return a greeting for one name.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Who to greet.',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
];

let buffer = Buffer.alloc(0);

function writeMessage(message, framing) {
  const body = JSON.stringify(message);
  if (framing === 'newline') {
    process.stdout.write(body + '\n');
    return;
  }
  process.stdout.write(
    'Content-Length: ' + Buffer.byteLength(body, 'utf8') + '\r\n\r\n' + body
  );
}

function respond(id, result, framing) {
  writeMessage({ jsonrpc: '2.0', id: id, result: result }, framing);
}

function fail(id, code, message, framing) {
  writeMessage(
    { jsonrpc: '2.0', id: id, error: { code: code, message: message } },
    framing
  );
}

function callTool(params) {
  const name = params && params.name;
  const args = (params && params.arguments) || {};

  if (name !== 'hello_greet') {
    return {
      content: [{ type: 'text', text: 'Unknown tool: ' + String(name) }],
      isError: true,
    };
  }

  if (typeof args.name !== 'string' || args.name.trim() === '') {
    return {
      content: [{ type: 'text', text: 'Pass a non-empty name.' }],
      isError: true,
    };
  }

  return {
    content: [{ type: 'text', text: 'Hello, ' + args.name.trim() + '.' }],
  };
}

function handle(raw, framing) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch (error) {
    process.stderr.write('hello: invalid JSON on stdin: ' + error.message + '\n');
    return;
  }

  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    if (message && message.id !== undefined) {
      fail(message.id, -32600, 'Invalid Request', framing);
    }
    return;
  }

  const id = message.id;
  const params = message.params || {};

  // Notifications have no id and must not be answered.
  if (id === undefined || id === null) {
    return;
  }

  switch (message.method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      respond(
        id,
        {
          protocolVersion: SUPPORTED_PROTOCOLS.has(requested) ? requested : PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
        framing
      );
      return;
    }
    case 'ping':
      respond(id, {}, framing);
      return;
    case 'tools/list':
      respond(id, { tools: TOOLS }, framing);
      return;
    case 'tools/call':
      respond(id, callTool(params), framing);
      return;
    default:
      fail(id, -32601, 'Method not found: ' + message.method, framing);
  }
}

function drain() {
  for (;;) {
    if (buffer.length === 0) return;

    const head = buffer.subarray(0, Math.min(buffer.length, 16)).toString('ascii');

    if (/^content-length:/i.test(head)) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;

      const header = buffer.subarray(0, headerEnd).toString('ascii');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        buffer = buffer.subarray(headerEnd + 4);
        continue;
      }

      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (buffer.length < start + length) return;

      const body = buffer.subarray(start, start + length).toString('utf8');
      buffer = buffer.subarray(start + length);
      handle(body, 'content-length');
      continue;
    }

    if (/^\s*\{/.test(head)) {
      const newline = buffer.indexOf('\n');
      if (newline === -1) return;

      const line = buffer.subarray(0, newline).toString('utf8').trim();
      buffer = buffer.subarray(newline + 1);
      if (line) handle(line, 'newline');
      continue;
    }

    // A partial header or leading whitespace: wait for more bytes.
    if (buffer.length < 16 && /^[a-z\s-]*$/i.test(head)) return;

    // An unknown byte must not wedge the stream.
    buffer = buffer.subarray(1);
  }
}

process.stdin.on('data', function (chunk) {
  buffer = Buffer.concat([buffer, chunk]);
  drain();
});

process.stdin.on('end', function () {
  process.exit(0);
});
