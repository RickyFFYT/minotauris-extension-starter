import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

assert.equal(manifest.manifestVersion, 2, 'manifestVersion must be 2');

assert.equal(typeof manifest.id, 'string', 'id is required');
assert.match(manifest.id, /^[a-z0-9]+(\.[a-z0-9-]+)+$/, 'id must be lowercase reverse-DNS');
assert.ok(!manifest.id.includes('_'), 'id must not contain underscores');
assert.ok(manifest.id.length <= 128, 'id must be 128 characters or fewer');

assert.equal(typeof manifest.name, 'string', 'name is required');
assert.equal(typeof manifest.description, 'string', 'description is required');
assert.match(manifest.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'version must be semver');
assert.equal(typeof manifest.publisher?.id, 'string', 'publisher.id is required');

function checkPath(value, label) {
  assert.equal(typeof value, 'string', label + ' must be a string');
  assert.ok(!value.startsWith('/'), label + ' must be relative');
  assert.ok(!value.includes('..'), label + ' must not contain ..');
  assert.ok(!value.includes('\\'), label + ' must not contain a backslash');
  assert.ok(existsSync(path.join(root, value)), label + ' does not exist: ' + value);
}

if (manifest.runtime) {
  assert.equal(manifest.runtime.kind, 'process', 'runtime.kind must be process');
  assert.equal(manifest.runtime.transport, 'stdio', 'runtime.transport must be stdio');
  assert.ok(['node', 'python'].includes(manifest.runtime.language), 'runtime.language must be node or python');
  checkPath(manifest.runtime.entry, 'runtime.entry');
}

checkPath(manifest.view?.entry, 'view.entry');
assert.ok(Array.isArray(manifest.view.windows) && manifest.view.windows.length > 0, 'view.windows is required');

for (const skill of manifest.contributes?.skills || []) {
  checkPath(skill, 'contributes.skills');
}

if (manifest.contributes?.views) {
  for (const view of manifest.contributes.views) {
    assert.equal(typeof view.id, 'string', 'a contributed view needs an id');
    assert.equal(typeof view.title, 'string', 'a contributed view needs a title');
  }
}

console.log('ok: manifest fields and paths');
