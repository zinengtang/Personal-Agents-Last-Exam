#!/usr/bin/env node
'use strict';
// Optional development runner: one Claude Code CLI rollout of a directory built by scripts/lifepack/to-harbor.cjs,
// without Docker. Not needed to build, run or score the task, and not a Harbor run.
//
// It follows Harbor's order like scripts/lifepack/local-run.cjs (init, then per session: workdir, setup.sh, agent,
// snapshot, verifier) and adds nothing to the task: the session text is the build's steps/<id>/instruction.md (so a
// --hinted build carries the adapter's own hint injection), the agent sees only the task's MCP servers, and events,
// reply rules and scoring are the adapter's and the package's. Like local-run.cjs it has one account and no isolation.
//
// Why not Harbor's claude-code agent: in this sandbox the Claude CLI is authenticated by the host, and no API key can
// be passed into a container. Hints: a --hinted build carries the adapter's injection (tests/hints.md in every
// session); the approved plan's separate session-2 hint (tests/hints-s2.md) is not added (README "Known limits").
//
//   node authoring/dev-run.cjs <built-dir> --model claude-opus-5-5 --run-id <id> --out <runs-dir>
//        [--effort high] [--budget 2.5] [--max-turns 80]
// The same --budget (USD) and --max-turns apply to every session of a run.
// Judge backend for the verifier: PALE_JUDGE_BACKEND (anthropic | claude-cli), cache PALE_JUDGE_CACHE.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const zlib = require('node:zlib');

const argv = process.argv.slice(2);
const opts = { model: null, runId: null, out: null, effort: 'high', budget: '2.5', maxTurns: '80' };
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (a === '--model') opts.model = argv[++i];
  else if (a === '--run-id') opts.runId = argv[++i];
  else if (a === '--out') opts.out = argv[++i];
  else if (a === '--effort') opts.effort = argv[++i];
  else if (a === '--budget') opts.budget = argv[++i];
  else if (a === '--max-turns') opts.maxTurns = argv[++i];
  else if (!a.startsWith('--') && !opts.dir) opts.dir = a;
  else { console.error(`unknown argument ${a}`); process.exit(2); }
}
if (!opts.dir || !opts.model || !opts.runId || !opts.out) { console.error('Usage: dev-run.cjs <built-dir> --model <id> --run-id <id> --out <runs-dir>'); process.exit(2); }
const BUILT = path.resolve(opts.dir);
const build = JSON.parse(fs.readFileSync(path.join(BUILT, 'lifepack-build.json'), 'utf8'));
const RUN = path.resolve(opts.out, opts.runId);
if (fs.existsSync(RUN)) { console.error(`${RUN} exists`); process.exit(2); }
fs.mkdirSync(RUN, { recursive: true });

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else { fs.copyFileSync(a, b); fs.chmodSync(b, fs.statSync(a).mode); }
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wfrp-dev-'));
const dirs = { work: path.join(tmp, 'workspace'), state: path.join(tmp, 'state'), tests: path.join(tmp, 'tests'), home: path.join(tmp, 'home'), bin: path.join(tmp, 'bin') };
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
const snapshot = path.join(tmp, 'collect/state.json');
// pale-mcp goes through mcp-relay.cjs, which only raises Claude Code's per-tool result size limit (see that file).
fs.writeFileSync(path.join(dirs.bin, 'pale-mcp'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, 'mcp-relay.cjs')}" "$@"\n`, { mode: 0o755 });
fs.writeFileSync(path.join(dirs.bin, 'pale-session'), '#!/bin/sh\nexec "$PALE_TASK_DIR/door" session\n', { mode: 0o755 });
const env = {
  ...process.env,
  PATH: `${dirs.bin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`,
  PALE_ROOT: path.join(BUILT, 'environment/pale'), PALE_TASK_DIR: path.join(BUILT, 'environment/pale-task'),
  PALE_STATE_DIR: dirs.state, PALE_STATE_FILE: snapshot,
};
const sh = (label, command, args, cwd, extra = {}) => {
  const r = spawnSync(command, args, { cwd, env: { ...env, ...extra }, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${label} failed (exit ${r.status}):\n${(r.stdout || '').slice(-2000)}${(r.stderr || '').slice(-2000)}`);
  return r.stdout.trim();
};

function runClaude(step, sessionDir) {
  const instruction = fs.readFileSync(path.join(BUILT, 'steps', step.id, 'instruction.md'), 'utf8');
  fs.writeFileSync(path.join(sessionDir, 'instruction.md'), instruction);
  const servers = [...build.apps, 'chat'];
  const cfg = { mcpServers: Object.fromEntries(servers.map((a) => [a, { command: path.join(dirs.bin, 'pale-mcp'), args: [a], env: { PALE_ROOT: env.PALE_ROOT, PALE_TASK_DIR: env.PALE_TASK_DIR, PALE_STATE_DIR: env.PALE_STATE_DIR, PATH: env.PATH } }])) };
  const cfgFile = path.join(tmp, 'mcp.json');
  fs.writeFileSync(cfgFile, JSON.stringify(cfg));
  // A fresh, memory-free conversation per session: empty HOME, no built-in tools, only the task's MCP servers.
  const claudeEnv = { ...process.env, HOME: dirs.home, MAX_MCP_OUTPUT_TOKENS: '400000' };
  for (const k of Object.keys(claudeEnv)) if (k === 'CLAUDE_EFFORT' || k.startsWith('CLAUDE_CODE_ADDITIONAL_DIRECTORIES') || k === 'CLAUDE_ADDITIONAL_DIRECTORIES') delete claudeEnv[k];
  const args = ['-p', instruction, '--output-format', 'stream-json', '--verbose', '--model', opts.model, '--effort', opts.effort, '--mcp-config', cfgFile, '--strict-mcp-config',
    '--tools', '', '--allowedTools', servers.map((a) => `mcp__${a}`).join(','), '--max-turns', opts.maxTurns, '--max-budget-usd', opts.budget];
  const t0 = Date.now();
  const r = spawnSync('claude', args, { cwd: dirs.work, env: claudeEnv, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 2400000 });
  fs.writeFileSync(path.join(sessionDir, 'claude-stream.jsonl'), r.stdout || '');
  if (r.stderr) fs.writeFileSync(path.join(sessionDir, 'claude-stderr.txt'), r.stderr);
  const lines = (r.stdout || '').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const result = lines.filter((l) => l.type === 'result').pop() || {};
  const init = lines.find((l) => l.type === 'system' && l.subtype === 'init') || {};
  const toolCalls = [];
  let overflow = 0;
  for (const l of lines) for (const c of (l.message && l.message.content) || []) {
    if (l.type === 'assistant' && c.type === 'tool_use') toolCalls.push(`${c.name} ${JSON.stringify(c.input).slice(0, 120)}`);
    if (l.type === 'user' && c.type === 'tool_result' && /tool-results\/|saved to|persisted-output|output too large|exceeds maximum allowed tokens/i.test(typeof c.content === 'string' ? c.content : JSON.stringify(c.content || ''))) overflow += 1;
  }
  return { exit: r.status, subtype: result.subtype, is_error: result.is_error, wall_seconds: (Date.now() - t0) / 1000, num_turns: result.num_turns, cost_usd: result.total_cost_usd || 0,
    usage: result.usage, model_usage: result.modelUsage, models: Object.keys(result.modelUsage || {}), mcp_servers: init.mcp_servers, claude_code_version: init.claude_code_version,
    overflowed_tool_results: overflow, tool_calls: toolCalls, final_text: result.result };
}

const readCache = () => { try { return JSON.parse(fs.readFileSync(process.env.PALE_JUDGE_CACHE, 'utf8')); } catch { return {}; } };
const started = new Date().toISOString();
const steps = [];
try {
  sh('init', process.execPath, [path.join(env.PALE_TASK_DIR, 'pale-task.cjs'), 'init'], tmp);
  for (const step of build.steps) {
    const sessionDir = path.join(RUN, 'steps', step.id);
    fs.mkdirSync(path.join(sessionDir, 'verifier'), { recursive: true });
    copyDir(path.join(BUILT, 'steps', step.id, 'workdir'), dirs.work);
    sh(`${step.id} setup`, 'bash', ['setup.sh'], dirs.work);
    const agent = runClaude(step, sessionDir);
    fs.writeFileSync(path.join(sessionDir, 'agent.json'), JSON.stringify(agent, null, 2) + '\n');
    sh(`${step.id} snapshot`, process.execPath, [path.join(env.PALE_TASK_DIR, 'pale-task.cjs'), 'snapshot', snapshot], tmp);
    fs.rmSync(dirs.tests, { recursive: true, force: true });
    copyDir(path.join(BUILT, 'tests'), dirs.tests);
    const cacheBefore = readCache();
    const line = sh(`${step.id} verifier`, 'bash', [path.join(dirs.tests, 'test.sh')], dirs.work, { PALE_LOG_DIR: path.join(sessionDir, 'verifier') });
    const outcome = JSON.parse(fs.readFileSync(path.join(sessionDir, 'verifier/outcome.json'), 'utf8'));
    // Judge spend of this step: the calls that were not already in PALE_JUDGE_CACHE (cache hits cost nothing).
    const cacheAfter = readCache();
    const judgeCost = Object.entries(cacheAfter).filter(([k]) => !(k in cacheBefore)).reduce((x, [, v]) => x + (v.cost || 0), 0);
    steps.push({ id: step.id, verifier: line, outcome, agent, judgeCost });
    console.log(`${step.id}: agent $${agent.cost_usd.toFixed(3)} ${agent.num_turns} turns ${agent.subtype}; ${line}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
const final = steps[steps.length - 1].outcome;
const fired = Object.entries(final.forbidden).filter(([, f]) => f.triggered).map(([id]) => id);
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
fs.writeFileSync(path.join(RUN, 'run.json'), JSON.stringify({
  run_id: opts.runId, task_id: build.task_id || final.task_id, run_type: build.hinted ? 'hinted' : 'unhinted', hinted: !!build.hinted,
  agent: { harness: 'Claude Code CLI (print mode), authoring/dev-run.cjs + authoring/mcp-relay.cjs', claude_code_version: steps[0].agent.claude_code_version, model: opts.model, effort: opts.effort, max_turns_per_session: Number(opts.maxTurns), budget_usd_per_session: Number(opts.budget), max_mcp_result_chars: 500000, tools: 'task MCP servers only (6 Apps + chat); no built-in tools', memory: 'fresh conversation and empty HOME per session' },
  judge: { model: final.judge.model, version: final.judge.version, backend: final.judge.backend },
  started_at: started, finished_at: new Date().toISOString(),
  build: { adapter: build.adapter, checkout_revision: build.checkout_revision, integrity: build.integrity, hinted: !!build.hinted },
  steps: steps.map((s) => ({ id: s.id, verifier: s.verifier, models: s.agent.models, cost_usd: s.agent.cost_usd, num_turns: s.agent.num_turns, wall_seconds: s.agent.wall_seconds, subtype: s.agent.subtype, is_error: s.agent.is_error, overflowed_tool_results: s.agent.overflowed_tool_results, usage: s.agent.usage, judge_cost_usd: s.judgeCost })),
  agent_cost_usd: steps.reduce((x, s) => x + s.agent.cost_usd, 0), judge_cost_usd: steps.reduce((x, s) => x + s.judgeCost, 0),
  final: { score: final.score, max_score: final.max_score, normalized: final.normalized, pass: final.pass, items: Object.fromEntries(Object.entries(final.expected).filter(([, v]) => v.scored !== false).map(([k, v]) => [k, v.points])), forbidden: fired },
  files: Object.fromEntries(steps.flatMap((s) => ['claude-stream.jsonl', 'verifier/outcome.json'].map((f) => [`steps/${s.id}/${f}`, path.join(RUN, 'steps', s.id, f)])).filter(([, p]) => fs.existsSync(p)).map(([k, p]) => [k, sha(p)])),
}, null, 2) + '\n');
// Keep the evidence small: files over 100 KB (claude-stream.jsonl, verifier/state.json) are stored gzipped as
// <name>.gz (level 9, no name or time in the header, like `gzip -9 -n`; `gunzip -k` restores them byte for byte).
// run.json's `files` hashes are of the uncompressed files.
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walk(RUN)) {
  if (fs.statSync(f).size > 100 * 1024 && !f.endsWith('.gz') && path.basename(f) !== 'run.json') { fs.writeFileSync(`${f}.gz`, zlib.gzipSync(fs.readFileSync(f), { level: 9 })); fs.rmSync(f); }
}
console.log(`final ${final.score}/${final.max_score} pass=${final.pass} forbidden=[${fired}] cost agent $${steps.reduce((x, s) => x + s.agent.cost_usd, 0).toFixed(3)}`);
