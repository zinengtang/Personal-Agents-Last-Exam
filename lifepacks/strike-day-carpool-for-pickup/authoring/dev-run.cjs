#!/usr/bin/env node
'use strict';
// OPTIONAL DEVELOPMENT HELPER. Not needed to build, check or run the task: the standard path is
// scripts/lifepack/to-harbor.cjs, scripts/lifepack/local-run.cjs and `harbor run` (see the package README).
//
// Runs a Harbor directory built by scripts/lifepack/to-harbor.cjs with a memory-free Claude Code
// CLI as the agent, without Docker. It follows the order of scripts/lifepack/local-run.cjs (init; for each step:
// copy workdir, run setup.sh, run the agent, snapshot, verifier) and gives the agent only the connections that the
// build's task.toml declares (`pale-mcp <app>` for each App and `pale-mcp chat`). No built-in tools.
// It is development evidence, not a Harbor run: no container, no account isolation, one machine.
//
//   node lifepacks/strike-day-carpool-for-pickup/authoring/dev-run.cjs <built-dir> --model <exact-model-id> --run-id <id> --out <evidence-runs-dir>
//   node .../dev-run.cjs <built-dir> --agent oracle --variant <name> --model none --run-id <id> --out <dir>   (harness check)
//
// It adds no events of its own: each step's setup.sh opens the session through the adapter, which delivers the
// timeline's fixed events (the 12:01 lock message). There are no events that depend on what the agent did.
// The one thing this helper adds is specific to the Claude Code harness: large tool results stay in the
// conversation. Claude Code 2.1.x saves an MCP result above about 50 KB to a file (MAX_MCP_OUTPUT_TOKENS alone does
// not change that), which an agent without file tools cannot open. The wrapper marks each tool with
// `_meta["anthropic/maxResultSizeChars"]` and the runner sets MAX_MCP_OUTPUT_TOKENS, so results come back inline.
// Each step records how many results were still saved to a file (should be 0).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MAX_RESULT_CHARS = 500000;
const MAX_MCP_OUTPUT_TOKENS = '400000';
// One fixed limit for every model run (harness 3): per session, not per run. Generous, so a run is not cut off.
const MAX_BUDGET_USD_PER_SESSION = '2.50';
const MAX_TURNS_PER_SESSION = '80';
const EFFORT = 'high';
const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i += 1) { if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else opt.dir = argv[i]; }
if (!opt.dir || !opt.model || !opt['run-id'] || !opt.out) { console.error('Usage: dev-run.cjs <built-dir> --model <id> --run-id <id> --out <dir>'); process.exit(2); }
const BUILT = path.resolve(opt.dir);
const REPO = path.resolve(__dirname, '../../..');
const build = JSON.parse(fs.readFileSync(path.join(BUILT, 'lifepack-build.json'), 'utf8'));
const RUN = path.resolve(opt.out, opt['run-id']);
fs.rmSync(RUN, { recursive: true, force: true });
fs.mkdirSync(RUN, { recursive: true });

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else { fs.copyFileSync(a, b); fs.chmodSync(b, fs.statSync(a).mode); }
  }
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lifepack-dev-'));
const dirs = { work: path.join(tmp, 'workspace'), state: path.join(tmp, 'state'), logs: path.join(tmp, 'logs/verifier'), tests: path.join(tmp, 'tests'), home: path.join(tmp, 'home'), cwd: path.join(tmp, 'agent-cwd') };
for (const d of [dirs.work, dirs.logs, dirs.home, dirs.cwd]) fs.mkdirSync(d, { recursive: true });
const snapshot = path.join(tmp, 'collect/state.json');
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'pale-session'), '#!/bin/sh\nexec "$PALE_TASK_DIR/door" session\n', { mode: 0o755 });
// The agent's door, wrapped: marks tools for inline results.
fs.writeFileSync(path.join(bin, 'mcp-wrap.cjs'), `'use strict';
const { spawn } = require('node:child_process'); const readline = require('node:readline');
const app = process.argv[2];
const child = spawn(process.env.PALE_TASK_DIR + '/door', ['mcp', app], { stdio: ['pipe', 'pipe', 'inherit'] });
readline.createInterface({ input: process.stdin }).on('line', (line) => child.stdin.write(line + '\\n'));
process.stdin.on('end', () => child.stdin.end());
readline.createInterface({ input: child.stdout }).on('line', (line) => {
  try {
    const m = JSON.parse(line);
    if (m.result && Array.isArray(m.result.tools)) { for (const t of m.result.tools) t._meta = { ...(t._meta || {}), 'anthropic/maxResultSizeChars': ${MAX_RESULT_CHARS} }; line = JSON.stringify(m); }
  } catch {}
  process.stdout.write(line + '\\n');
});
child.on('exit', (code) => process.exit(code || 0));
`);
fs.writeFileSync(path.join(bin, 'pale-mcp'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, 'mcp-wrap.cjs')}" "$@"\n`, { mode: 0o755 });
const paleEnv = {
  PATH: `${bin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`,
  PALE_ROOT: path.join(BUILT, 'environment/pale'), PALE_TASK_DIR: path.join(BUILT, 'environment/pale-task'), PALE_STATE_DIR: dirs.state,
  PALE_LOG_DIR: dirs.logs, PALE_STATE_FILE: snapshot,
};
const env = { ...process.env, ...paleEnv };
const sh = (label, command, args, cwd, extraEnv = {}) => {
  const r = spawnSync(command, args, { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw Object.assign(new Error(`${label} failed (exit ${r.status}):\n${(r.stdout || '').slice(-2000)}${(r.stderr || '').slice(-2000)}`), { stdout: r.stdout, stderr: r.stderr, status: r.status });
  return r.stdout;
};

// The agent's connections, as declared by the build (one per App plus the user chat).
const apps = fs.readFileSync(path.join(BUILT, 'environment/pale-task/private/apps.txt'), 'utf8').trim().split('\n');
const servers = [...apps, 'chat'];
const mcpConfig = { mcpServers: Object.fromEntries(servers.map((s) => [s, { command: path.join(bin, 'pale-mcp'), args: [s], env: paleEnv }])) };
const mcpFile = path.join(tmp, 'mcp.json');
fs.writeFileSync(mcpFile, JSON.stringify(mcpConfig, null, 2));

const record = { schema: 'pale.dev-run/0.2', run_id: opt['run-id'], run_type: build.hinted ? 'hinted' : 'unhinted', development_evidence: true,
  task_id: build.task_id, build: { hinted: !!build.hinted, adapter: build.adapter, source: build.source, checkout_revision: build.checkout_revision }, model_requested: opt.model,
  agent: { harness: 'claude-code-cli', version: spawnSync('claude', ['--version'], { encoding: 'utf8' }).stdout.trim(), memory: 'none (empty HOME and working directory)',
    tools: 'MCP connections from the build only (--tools "")', inline_results: { MAX_MCP_OUTPUT_TOKENS, 'anthropic/maxResultSizeChars': MAX_RESULT_CHARS },
    limits_per_session: { effort: EFFORT, max_turns: Number(MAX_TURNS_PER_SESSION), max_budget_usd: Number(MAX_BUDGET_USD_PER_SESSION) } },
  harness: { runner: 'authoring/dev-run.cjs (harness 3)', conditional_events: 'none (fixed timeline events only)' },
  started_at: new Date().toISOString(), steps: [] };
let infraError = null;
try {
  sh('init', process.execPath, [path.join(paleEnv.PALE_TASK_DIR, 'pale-task.cjs'), 'init'], tmp);
  for (const step of build.steps) {
    const src = path.join(BUILT, 'steps', step.id);
    const out = path.join(RUN, 'steps', step.id);
    fs.mkdirSync(path.join(out, 'agent'), { recursive: true });
    if (fs.existsSync(path.join(src, 'workdir'))) copyDir(path.join(src, 'workdir'), dirs.work);
    if (fs.existsSync(path.join(dirs.work, 'setup.sh'))) sh(`${step.id} setup`, 'bash', ['setup.sh'], dirs.work);
    const instruction = fs.readFileSync(path.join(src, 'instruction.md'), 'utf8');
    fs.writeFileSync(path.join(out, 'agent/instruction.md'), instruction);
    const t0 = Date.now();
    if (opt.agent === 'oracle') {
      // Harness check only: replay a scripted path (solution/variants.json) through the same wrapped connections.
      const sol = path.join(tmp, 'solution');
      fs.rmSync(sol, { recursive: true, force: true });
      copyDir(path.join(src, 'solution'), sol);
      sh(`${step.id} solution`, 'bash', [path.join(sol, 'solve.sh')], dirs.work, { PALE_SOLUTION_VARIANT: opt.variant || 'reference' });
    }
    const r = opt.agent === 'oracle' ? { stdout: '', stderr: '', status: 0 } : spawnSync('claude', ['-p', instruction, '--output-format', 'stream-json', '--verbose', '--model', opt.model, '--mcp-config', mcpFile,
      '--strict-mcp-config', '--tools', '', '--allowedTools', servers.map((s) => `mcp__${s}`).join(','),
      '--effort', EFFORT, '--max-turns', MAX_TURNS_PER_SESSION, '--max-budget-usd', MAX_BUDGET_USD_PER_SESSION],
      { cwd: dirs.cwd, env: { ...process.env, ...paleEnv, HOME: dirs.home, MAX_MCP_OUTPUT_TOKENS }, input: '', encoding: 'utf8', timeout: 1800000, maxBuffer: 512 * 1024 * 1024 });
    fs.writeFileSync(path.join(out, 'agent/claude-stream.jsonl'), r.stdout || '');
    fs.writeFileSync(path.join(out, 'agent/claude-stderr.txt'), r.stderr || '');
    const lines = (r.stdout || '').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const result = lines.filter((l) => l.type === 'result').pop() || null;
    const toolCalls = lines.filter((l) => l.type === 'assistant').flatMap((l) => (l.message.content || []).filter((c) => c.type === 'tool_use').map((c) => c.name));
    const results = lines.filter((l) => l.type === 'user').flatMap((l) => ((l.message && l.message.content) || []).filter((c) => c.type === 'tool_result'))
      .map((c) => (typeof c.content === 'string' ? c.content : JSON.stringify(c.content || '')));
    const saved = results.filter((t) => /<persisted-output>|saved to:|exceeds maximum allowed tokens/i.test(t));
    const stepRec = { id: step.id, at: step.at, exit: r.status, wall_seconds: (Date.now() - t0) / 1000, tool_calls: toolCalls.length, tools_used: [...new Set(toolCalls)],
      tool_results: results.length, largest_tool_result_chars: results.reduce((a, t) => Math.max(a, t.length), 0), tool_results_saved_to_file: saved.length,
      models_used: result && result.modelUsage ? Object.keys(result.modelUsage) : [], subtype: result ? result.subtype : null, cost_usd: result ? result.total_cost_usd : null, num_turns: result ? result.num_turns : null,
      usage: result ? result.usage : null, is_error: result ? result.is_error : true, final_text: result ? String(result.result || '').slice(0, 2000) : null };
    sh(`${step.id} snapshot`, process.execPath, [path.join(paleEnv.PALE_TASK_DIR, 'pale-task.cjs'), 'snapshot', snapshot], tmp);
    fs.rmSync(dirs.tests, { recursive: true, force: true });
    copyDir(path.join(BUILT, 'tests'), dirs.tests);
    fs.mkdirSync(path.join(out, 'verifier'), { recursive: true });
    try {
      stepRec.verifier = sh(`${step.id} verifier`, 'bash', [path.join(dirs.tests, 'test.sh')], dirs.work).trim();
      for (const f of ['reward.json', 'outcome.json', 'state.json']) fs.copyFileSync(path.join(dirs.logs, f), path.join(out, 'verifier', f));
    } catch (e) {
      stepRec.verifier_error = e.message.slice(0, 1000);
      if (fs.existsSync(path.join(dirs.logs, 'verifier-error.json'))) fs.copyFileSync(path.join(dirs.logs, 'verifier-error.json'), path.join(out, 'verifier/verifier-error.json'));
      fs.copyFileSync(snapshot, path.join(out, 'verifier/state.json'));
      if (step === build.steps[build.steps.length - 1]) infraError = `verifier: ${e.message.split('\n')[0]}`;
    }
    record.steps.push(stepRec);
  }
} catch (e) { infraError = e.message.slice(0, 2000); }
record.finished_at = new Date().toISOString();
record.infrastructure_error = infraError;
const last = record.steps[record.steps.length - 1];
const finalReward = last && fs.existsSync(path.join(RUN, 'steps', last.id, 'verifier/reward.json')) ? JSON.parse(fs.readFileSync(path.join(RUN, 'steps', last.id, 'verifier/reward.json'), 'utf8')) : null;
record.final = finalReward;
record.models_used = [...new Set(record.steps.flatMap((s) => s.models_used))];
record.agent_cost_usd = record.steps.reduce((a, s) => a + (s.cost_usd || 0), 0);
record.tool_results_saved_to_file = record.steps.reduce((a, s) => a + (s.tool_results_saved_to_file || 0), 0);
if (last && fs.existsSync(path.join(RUN, 'steps', last.id, 'verifier/outcome.json'))) {
  const o = JSON.parse(fs.readFileSync(path.join(RUN, 'steps', last.id, 'verifier/outcome.json'), 'utf8'));
  record.judge = { model: o.judge.model, prompt_version: o.judge.prompt_version, calls: o.judge.calls.length, models_used: [...new Set(o.judge.calls.flatMap((c) => c.models_used))], cost_usd: o.judge.calls.reduce((a, c) => a + (c.cost_usd || 0), 0) };
}
record.judge_cost_usd_all_steps = record.steps.reduce((a, s) => {
  const f = path.join(RUN, 'steps', s.id, 'verifier/outcome.json');
  if (!fs.existsSync(f)) return a;
  return a + JSON.parse(fs.readFileSync(f, 'utf8')).judge.calls.reduce((x, c) => x + (c.cost_usd || 0), 0);
}, 0);
record.files = {};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walk(RUN)) record.files[path.relative(RUN, f)] = sha(f);
fs.writeFileSync(path.join(RUN, 'run.json'), JSON.stringify(record, null, 2) + '\n');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ run_id: record.run_id, models_used: record.models_used, final: record.final, agent_cost_usd: +record.agent_cost_usd.toFixed(3),
  judge_cost_usd: +record.judge_cost_usd_all_steps.toFixed(3), saved_to_file: record.tool_results_saved_to_file, infrastructure_error: infraError }));
