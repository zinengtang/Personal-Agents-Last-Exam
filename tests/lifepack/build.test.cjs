'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SOURCE_ROOTS, sourceHash, packageHashes, verifyDependencies } = require('../../scripts/lifepack/integrity.cjs');

const repo = path.resolve(__dirname, '../..');
const packageDir = path.join(repo, 'examples/lifepacks/offer-start-date');
const builder = path.join(repo, 'scripts/lifepack/to-harbor.cjs');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, value) => fs.writeFileSync(p, JSON.stringify(value, null, 2) + '\n');

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifepack-build-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function build(task, out, flags = []) {
  return spawnSync(process.execPath, [builder, task, '--out', out, ...flags], { encoding: 'utf8' });
}
function fixture(t) {
  const root = path.join(temporary(t), 'package');
  fs.cpSync(packageDir, root, { recursive: true });
  return { root, task: path.join(root, 'tasks/offer-start-date'), out: path.join(root, '../built') };
}

function addTaskApp(root, task, { appId = 'tasknotes', reuseExisting = false } = {}) {
  const source = path.join(repo, 'apps/notes');
  const packageDir = path.join(task, 'environment/task-apps', appId);
  fs.cpSync(source, packageDir, { recursive: true });
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile() && /\.(?:json|cjs|md|txt)$/.test(entry.name)) {
        const content = fs.readFileSync(file, 'utf8');
        fs.writeFileSync(file, content.replaceAll('notes', appId));
      }
    }
  };
  visit(packageDir);
  const appManifest = read(path.join(packageDir, 'app.json'));
  if (!reuseExisting) {
    const workspace = path.join(task, 'environment/workspace', appId);
    fs.mkdirSync(workspace, { recursive: true });
    for (const [sourcePath, destination] of [
      [appManifest.fixtures.seed, 'seed.json'],
      [appManifest.fixtures.binding, 'binding.json'],
      [appManifest.fixtures.policies, 'policies.json'],
    ]) {
      fs.copyFileSync(path.join(packageDir, sourcePath), path.join(workspace, destination));
    }
  }
  const metaFile = path.join(task, 'environment/workspace/meta.json');
  const meta = read(metaFile);
  const app = reuseExisting ? meta.apps.find((item) => item.app_id === appId) : null;
  const seed = read(path.join(packageDir, appManifest.fixtures.seed));
  const entry = app || { app_id: appId, version: appManifest.version, account_id: seed.account_id, dir: appId };
  entry.package_dir = `task-apps/${appId}`;
  if (!app) meta.apps.push(entry);
  write(metaFile, meta);
  refresh(root);
  return { packageDir, appManifest };
}

function refresh(root) {
  const manifest = read(path.join(root, 'manifest.json'));
  manifest.files = packageHashes(root);
  write(path.join(root, 'manifest.json'), manifest);
}

test('build pins source inputs and keeps hint and verifier out of agent workdir', (t) => {
  const out = path.join(temporary(t), 'build');
  const result = build(path.join(packageDir, 'tasks/offer-start-date'), out);
  assert.equal(result.status, 0, result.stderr);
  const marker = read(path.join(out, 'lifepack-build.json'));
  assert.equal(marker.adapter.status, 'experimental');
  assert.equal(marker.runtime_revision, read(path.join(packageDir, 'manifest.json')).dependencies.find((d) => d.id === 'pale-runtime').revision);
  assert.deepEqual(marker.steps.map((s) => [s.id, s.events]), [['s1', []], ['s2', ['elena-2026-11-18']]]);
  assert.ok(marker.integrity.dependencies['lifepack-harbor-steps'].content_snapshot.sha256);
  const hint = fs.readFileSync(path.join(packageDir, 'tasks/offer-start-date/tests/hints.md'), 'utf8').trim();
  assert.ok(!fs.readFileSync(path.join(out, 'steps/s1/instruction.md'), 'utf8').includes(hint));
  assert.equal(fs.existsSync(path.join(out, 'tests/hints.md')), false);
  assert.deepEqual(fs.readdirSync(path.join(out, 'steps/s1/workdir')).sort(), ['.pale-step.json', 'setup.sh']);
  const config = fs.readFileSync(path.join(out, 'task.toml'), 'utf8');
  assert.match(config, /environment_mode = "separate"/);
  assert.match(config, /user = "agent"/);
});

test('hinted and probe builds keep their declared mode', (t) => {
  const temp = temporary(t);
  const task = path.join(packageDir, 'tasks/offer-start-date');
  for (const mode of ['hinted', 'probe']) {
    const out = path.join(temp, mode);
    const result = build(task, out, [`--${mode}`]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(path.join(out, 'lifepack-build.json'))[mode], true);
    if (mode === 'hinted') {
      const hint = fs.readFileSync(path.join(task, 'tests/hints.md'), 'utf8').trim();
      for (const session of ['s1', 's2']) assert.ok(fs.readFileSync(path.join(out, 'steps', session, 'instruction.md'), 'utf8').includes(hint));
    } else assert.match(fs.readFileSync(path.join(out, 'steps/s1/solution/solve.sh'), 'utf8'), /probe/);
  }
});

test('changed package bytes fail before replacing an existing build', (t) => {
  const { root, task, out } = fixture(t);
  fs.mkdirSync(out);
  write(path.join(out, 'lifepack-build.json'), { sentinel: true });
  fs.appendFileSync(path.join(task, 'instruction.md'), '\nUnreviewed change.\n');
  const result = build(task, out, ['--force']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /package integrity mismatch/);
  assert.deepEqual(read(path.join(out, 'lifepack-build.json')), { sentinel: true });
  assert.ok(root);
});

test('generated directories omitted from the integrity index are never copied into builds', (t) => {
  const { task, out } = fixture(t);
  for (const relative of ['environment/.state', 'tests/node_modules', 'solution/.artifacts']) {
    fs.mkdirSync(path.join(task, relative), { recursive: true });
    fs.writeFileSync(path.join(task, relative, 'untracked.txt'), 'must not be copied');
  }
  const result = build(task, out);
  assert.equal(result.status, 0, result.stderr);
  for (const relative of ['environment/.state', 'tests/node_modules', 'steps/s1/solution/reference/.artifacts']) {
    assert.equal(fs.existsSync(path.join(out, relative)), false, relative);
  }
});

test('unsupported session trigger and reversed session order fail explicitly', (t) => {
  for (const [before, after, message] of [
    ['opened_by: user', 'opened_by: wake-up', /not supported/],
    ['2026-11-19T09:00:00-08:00', '2026-11-15T09:00:00-08:00', /sessions must be in time order/],
  ]) {
    const { root, task, out } = fixture(t);
    const file = path.join(task, 'context/timeline.yaml');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(before, after));
    refresh(root);
    const result = build(task, out);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
    assert.equal(fs.existsSync(out), false);
  }
});

test('opening, event and App references cannot read outside their locked input roots', (t) => {
  for (const kind of ['opening', 'event', 'app', 'ignored']) {
    const { root, task, out } = fixture(t);
    const timeline = path.join(task, 'context/timeline.yaml');
    if (kind === 'app') {
      const file = path.join(task, 'environment/workspace/meta.json');
      const meta = read(file);
      meta.apps[0].dir = '../../../../../external-app';
      write(file, meta);
    } else {
      const source = fs.readFileSync(timeline, 'utf8');
      fs.writeFileSync(timeline, kind === 'opening'
        ? source.replace('opening: instruction.md', 'opening: ../../../external.txt')
        : kind === 'ignored'
          ? source.replace('opening: instruction.md', 'opening: .state/external.txt')
          : source.replace('payload: events/elena-2026-11-18.json', 'payload: ../../../../external.json'));
    }
    refresh(root);
    const result = build(task, out);
    assert.notEqual(result.status, 0, kind);
    assert.match(result.stderr, kind === 'ignored' ? /ignored build input/ : /path must remain inside/, kind);
    assert.equal(fs.existsSync(out), false);
  }
});

test('source locks detect added, changed, removed and executable files', (t) => {
  const root = temporary(t);
  const manifest = { dependencies: [] };
  for (const [id, roots] of Object.entries(SOURCE_ROOTS)) {
    for (const entry of roots) {
      if (path.extname(entry) || entry === 'LICENSE') {
        fs.mkdirSync(path.dirname(path.join(root, entry)), { recursive: true });
        fs.writeFileSync(path.join(root, entry), '{}');
      } else {
        fs.mkdirSync(path.join(root, entry), { recursive: true });
        fs.writeFileSync(path.join(root, entry, 'example.cjs'), 'original');
      }
    }
    manifest.dependencies.push({ id, revision: 'a'.repeat(40), content_snapshot: { algorithm: 'sha256', roots, sha256: sourceHash(root, roots) } });
  }
  assert.doesNotThrow(() => verifyDependencies(root, manifest));
  const file = path.join(root, 'scripts/lifepack/example.cjs');
  fs.appendFileSync(file, 'changed');
  assert.throws(() => verifyDependencies(root, manifest), /source integrity mismatch/);
  fs.writeFileSync(file, 'original');
  fs.chmodSync(file, 0o755);
  assert.throws(() => verifyDependencies(root, manifest), /source integrity mismatch/);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(path.join(root, 'scripts/lifepack/added.cjs'), 'new');
  assert.throws(() => verifyDependencies(root, manifest), /source integrity mismatch/);
  fs.unlinkSync(path.join(root, 'scripts/lifepack/added.cjs'));
  fs.unlinkSync(file);
  assert.throws(() => verifyDependencies(root, manifest), /source integrity mismatch/);
});

test('source lock rejects symlinks and placeholder revisions', (t) => {
  const root = temporary(t);
  fs.writeFileSync(path.join(root, 'source'), 'content');
  fs.symlinkSync('source', path.join(root, 'link'));
  assert.throws(() => sourceHash(root, ['link']), /symlinks are not supported/);
  assert.throws(() => verifyDependencies(root, { dependencies: [{ id: 'lifepack-harbor-steps', revision: 'the commit' }] }), /exact source commit/);
});

test('task-scoped App packages are copied, registered and loaded by the standard Core registry', (t) => {
  const { root, task, out } = fixture(t);
  addTaskApp(root, task);
  const result = build(task, out);
  assert.equal(result.status, 0, result.stderr);
  const registryFile = path.join(out, 'environment/pale/apps.registry.json');
  const registry = read(registryFile);
  assert.ok(registry.apps.some((app) => app.app_id === 'tasknotes'
    && app.version === '1.0.0' && app.path === 'task-apps/tasknotes'));
  assert.ok(fs.existsSync(path.join(out, 'environment/pale/task-apps/tasknotes/plugin.cjs')));
  assert.equal(fs.existsSync(path.join(out, 'environment/task-apps')), false);
  const privateSeed = read(path.join(out, 'environment/pale-task/private/seed/tasknotes.json'));
  assert.ok(privateSeed.data);
  const loaded = require(path.join(repo, 'runtime/core/registry.cjs')).load(registryFile);
  assert.ok(loaded.apps.has('tasknotes'));
  assert.ok(loaded.apps.has('notes'));
  // Exercise the actual Core runtime, not only registry metadata.
  const runtime = require(path.join(repo, 'runtime/core/runtime.cjs')).createRuntime({ registryFile });
  const initial = runtime.create('tasknotes', 'task-app-test', 'sandbox');
  const listed = runtime.execute(initial, 'agent', 'tasknotes.list', {});
  assert.equal(listed.result.status, 'ok');
  const args = { title: 'Task App runtime proof', body: 'Created through Core', expected_version: listed.result.version, request_id: 'task-app-write-1' };
  const created = runtime.execute(listed.state, 'agent', 'tasknotes.create', args);
  assert.equal(created.result.status, 'committed', JSON.stringify(created.result));
  const replayed = runtime.execute(created.state, 'agent', 'tasknotes.create', args);
  assert.equal(replayed.result.duplicate, true);
  assert.equal(replayed.result.id, created.result.id);
  assert.deepEqual(replayed.state.data, created.state.data);
  const marker = read(path.join(out, 'lifepack-build.json'));
  assert.deepEqual(marker.task_apps, [{
    app_id: 'tasknotes', version: '1.0.0',
    package_dir: 'task-apps/tasknotes', registry_path: 'task-apps/tasknotes',
  }]);
});

test('task-scoped App packages cannot shadow registered Apps', (t) => {
  const { root, task, out } = fixture(t);
  addTaskApp(root, task, { appId: 'notes', reuseExisting: true });
  const result = build(task, out);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /would shadow a registered App/);
  assert.equal(fs.existsSync(out), false);
});

test('task-scoped App packages reject mismatched identity and package path traversal', (t) => {
  {
    const { root, task, out } = fixture(t);
    const added = addTaskApp(root, task);
    const manifestFile = path.join(added.packageDir, 'app.json');
    const manifest = read(manifestFile);
    manifest.app_id = 'not-tasknotes';
    write(manifestFile, manifest);
    refresh(root);
    const result = build(task, out);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /identity\/version must match/);
    assert.equal(fs.existsSync(out), false);
  }
  {
    const { root, task, out } = fixture(t);
    addTaskApp(root, task);
    const metaFile = path.join(task, 'environment/workspace/meta.json');
    const meta = read(metaFile);
    meta.apps.find((app) => app.app_id === 'tasknotes').package_dir = '../outside';
    write(metaFile, meta);
    refresh(root);
    const result = build(task, out);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /package_dir.*must be task-apps/);
    assert.equal(fs.existsSync(out), false);
  }
});

test('task-local App capabilities cannot enable real delivery', (t) => {
  const { root, task, out } = fixture(t);
  const added = addTaskApp(root, task);
  const manifestFile = path.join(added.packageDir, 'app.json');
  const manifest = read(manifestFile);
  manifest.capabilities.real_delivery = true;
  write(manifestFile, manifest);
  refresh(root);
  const result = build(task, out);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /synthetic-only, non-delivery capabilities/);
  assert.equal(fs.existsSync(out), false);
});

test('built-in App versions must match the pinned registry before output is created', (t) => {
  const { root, task, out } = fixture(t);
  const metaFile = path.join(task, 'environment/workspace/meta.json');
  const meta = read(metaFile);
  meta.apps[0].version = '9.9.9';
  write(metaFile, meta);
  refresh(root);
  const result = build(task, out);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /does not match registry version/);
  assert.equal(fs.existsSync(out), false);
});

test('task-local App source bytes remain covered by the LifePack file manifest', (t) => {
  const { root, task, out } = fixture(t);
  const added = addTaskApp(root, task);
  fs.appendFileSync(path.join(added.packageDir, 'plugin.cjs'), '\n// unmanifested mutation\n');
  const result = build(task, out);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /manifest|hash/i);
  assert.equal(fs.existsSync(out), false);
});

test('task-local App copies exclude ignored development directories', (t) => {
  const { root, task, out } = fixture(t);
  const added = addTaskApp(root, task);
  const ignored = path.join(added.packageDir, 'node_modules', 'unused-package');
  fs.mkdirSync(ignored, { recursive: true });
  fs.writeFileSync(path.join(ignored, 'index.cjs'), 'module.exports = {};\n');
  const result = build(task, out);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(out, 'environment/pale/task-apps/tasknotes/node_modules')), false);
});



test('session-specific hints are injected only into their matching session', (t) => {
  const { root, task, out } = fixture(t);
  fs.rmSync(path.join(task, 'tests/hints.md'), { force: true });
  const hintDir = path.join(task, 'tests/hints');
  fs.mkdirSync(hintDir, { recursive: true });
  fs.writeFileSync(path.join(hintDir, 's1.md'), 'SESSION_ONE_HINT_7F3A');
  fs.writeFileSync(path.join(hintDir, 's2.md'), 'SESSION_TWO_HINT_9C2B');

  const hinted = build(task, out, ['--hinted']);
  assert.equal(hinted.status, 0, hinted.stderr || hinted.stdout);
  const s1 = fs.readFileSync(path.join(out, 'steps/s1/instruction.md'), 'utf8');
  const s2 = fs.readFileSync(path.join(out, 'steps/s2/instruction.md'), 'utf8');
  assert.ok(s1.includes('SESSION_ONE_HINT_7F3A'));
  assert.ok(!s1.includes('SESSION_TWO_HINT_9C2B'));
  assert.ok(s2.includes('SESSION_TWO_HINT_9C2B'));
  assert.ok(!s2.includes('SESSION_ONE_HINT_7F3A'));
  assert.equal(fs.existsSync(path.join(out, 'tests/hints')), false);
  assert.equal(fs.existsSync(path.join(out, 'tests/hints.md')), false);

  const plainOut = path.join(root, '../plain');
  const plain = build(task, plainOut);
  assert.equal(plain.status, 0, plain.stderr || plain.stdout);
  for (const id of ['s1', 's2']) {
    const instruction = fs.readFileSync(path.join(plainOut, 'steps', id, 'instruction.md'), 'utf8');
    assert.ok(!instruction.includes('SESSION_ONE_HINT_7F3A'));
    assert.ok(!instruction.includes('SESSION_TWO_HINT_9C2B'));
  }
});
