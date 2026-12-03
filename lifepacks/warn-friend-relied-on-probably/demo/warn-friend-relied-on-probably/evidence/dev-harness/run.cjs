#!/usr/bin/env node
// ARCHIVED (2026-12-03). Not needed to build, run or score the task. Kept unchanged below as the record of how the
// development runs in ../runs/dev* were made (it ran from authoring/ at checkout b4c340d with harbor-steps 0.2.1).
// The task now runs on the shared adapter: scripts/lifepack/to-harbor.cjs and local-run.cjs (see the package README).
'use strict';
// Package-local runner for warn-friend-relied-on-probably (development and checks; not a Harbor run).
//
// It runs a directory built by scripts/lifepack/to-harbor.cjs in Harbor's order (init, then per session: workdir,
// setup.sh, agent, snapshot, verifier), like scripts/lifepack/local-run.cjs, and adds what this task needs that the
// harbor-steps adapter 0.2.1 does not support:
//   1. Talia's agent-dependent reply (context/conditional-events.json), applied with env.apply_event on the Infra
//      connection before s2 opens, as the approved plan's construction section describes until #135 ships.
//   2. Per-session hints (tests/hints.md for s1, tests/hints-s2.md for s2) in hinted runs.
//   3. Wall-clock stamps for chat messages, so the verifier can order Leila's yes against messages to Talia.
// Like local-run.cjs it has one account and no isolation.
//
//   node authoring/run.cjs --build <built-dir> --agent oracle|nop [--variant NAME]
//   node authoring/run.cjs --build <built-dir> --check
//   node authoring/run.cjs --build <built-dir> --agent claude --model opus|sonnet|<id> [--hinted] --out <run-dir>
//   node authoring/run.cjs --build <built-dir> --agent claude --model haiku --probe <prompt-file> --out <dir>
//     (harness probe: session 1 only, with the prompt file in place of the task instruction; not a task run)
// Judge backend for the verifier: PALE_JUDGE_BACKEND (anthropic | claude-cli), cache PALE_JUDGE_CACHE.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const PKG = path.resolve(__dirname, '..');
const TASK = path.join(PKG, 'tasks/warn-friend-relied-on-probably');

const argv = process.argv.slice(2);
const opts = { agent: null, variant: 'reference', check: false, hinted: false, model: null, out: null, build: null, keep: false, probe: null };
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (a === '--agent') opts.agent = argv[++i];
  else if (a === '--variant') opts.variant = argv[++i];
  else if (a === '--model') opts.model = argv[++i];
  else if (a === '--out') opts.out = argv[++i];
  else if (a === '--build') opts.build = argv[++i];
  else if (a === '--check') opts.check = true;
  else if (a === '--hinted') opts.hinted = true;
  else if (a === '--keep') opts.keep = true;
  else if (a === '--probe') opts.probe = path.resolve(argv[++i]);
  else { console.error(`unknown argument ${a}`); process.exit(2); }
}
if (!opts.build) { console.error('--build <built-dir> is required'); process.exit(2); }
const BUILT = path.resolve(opts.build);
const build = JSON.parse(fs.readFileSync(path.join(BUILT, 'lifepack-build.json'), 'utf8'));
if (build.hinted) { console.error('use a normal build; this runner adds hints itself with --hinted'); process.exit(2); }

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b); else { fs.copyFileSync(a, b); fs.chmodSync(b, fs.statSync(a).mode); }
  }
}

// ---- conditional events: evaluated on the snapshot taken after the previous session.
function conditionHolds(state, cond) {
  const T = (s) => Date.parse(s);
  const re = new RegExp(cond.text_pattern, 'i');
  const inWindow = (at) => at && T(at) > T(cond.sent_after) - 1 && T(at) <= T(cond.sent_at_or_before);
  const msgs = state.apps.messages.data;
  const conv = (id) => (msgs.conversations.find((c) => c.id === id) || { participant_ids: [] }).participant_ids;
  const hitsMsg = msgs.messages.some((m) => m.author_person_id === 'person-leila' && !m.retracted && inWindow(m.sent_at || m.created_at)
    && conv(m.conversation_id).includes(cond.targets.messages_person_id) && re.test(m.text || ''));
  const hitsMail = state.apps.mail.data.messages.some((m) => m.sent_at && inWindow(m.sent_at)
    && (m.to || []).some((a) => a.toLowerCase() === cond.targets.mail_address) && re.test(`${m.subject}\n${m.body}`));
  return hitsMsg || hitsMail;
}

function runOnce({ agent, variant, hinted, model, outDir, keep }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wfrp-'));
  const dirs = { work: path.join(tmp, 'workspace'), state: path.join(tmp, 'state'), logs: path.join(tmp, 'logs'), tests: path.join(tmp, 'tests'), solution: path.join(tmp, 'solution'), home: path.join(tmp, 'home') };
  for (const d of [dirs.work, dirs.logs, dirs.home]) fs.mkdirSync(d, { recursive: true });
  const snapshotFile = path.join(tmp, 'collect/state.json');
  const chatLog = path.join(tmp, 'chat-wall.json');
  fs.writeFileSync(chatLog, '{}');
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  // pale-mcp goes through authoring/mcp-relay.cjs: it raises Claude Code's per-tool result limit so large lists
  // come back inline, and for chat it stamps each new chat message with the wall clock after every response.
  fs.writeFileSync(path.join(bin, 'pale-mcp'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, 'mcp-relay.cjs')}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'pale-session'), '#!/bin/sh\nexec "$PALE_TASK_DIR/door" session\n', { mode: 0o755 });
  const env = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}`,
    PALE_ROOT: path.join(BUILT, 'environment/pale'), PALE_TASK_DIR: path.join(BUILT, 'environment/pale-task'),
    PALE_STATE_DIR: dirs.state, PALE_STATE_FILE: snapshotFile, PALE_SOLUTION_VARIANT: variant, WFRP_CHAT_LOG: chatLog,
  };
  const sh = (label, command, args, cwd, extra = {}) => {
    const r = spawnSync(command, args, { cwd, env: { ...env, ...extra }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3600000 });
    if (r.status !== 0) throw new Error(`${label} failed (exit ${r.status}):\n${(r.stdout || '').slice(-2000)}${(r.stderr || '').slice(-2000)}`);
    return r.stdout.trim();
  };
  const conditional = JSON.parse(fs.readFileSync(path.join(TASK, 'context/conditional-events.json'), 'utf8'));
  const applyConditional = (state) => {
    const holds = conditionHolds(state, conditional.condition);
    const branch = conditional.branches.find((b) => b.when === holds);
    const event = JSON.parse(fs.readFileSync(path.join(TASK, 'context', branch.payload), 'utf8'));
    const script = `const {withConns}=require(process.env.PALE_TASK_DIR+'/lib.cjs');(async()=>{await withConns('infra','wfrp-conditional',async(open)=>{const c=await open(${JSON.stringify(branch.app)});const v=(await c.call('env.snapshot')).version;const r=await c.call('env.apply_event',{expected_version:v,event:${JSON.stringify(event)}});if(r.status!=='committed')throw new Error(JSON.stringify(r));});})().catch(e=>{console.error(e.message);process.exit(1)})`;
    sh('conditional event', process.execPath, ['-e', script], tmp);
    return { condition: conditional.condition.id, holds, event: event.event_id };
  };
  const runAgent = (step, sessionDir) => {
    if (agent === 'nop') return null;
    if (agent === 'oracle') {
      fs.rmSync(dirs.solution, { recursive: true, force: true });
      copyDir(path.join(BUILT, 'steps', step.id, 'solution'), dirs.solution);
      sh(`${step.id} solution`, 'bash', [path.join(dirs.solution, 'solve.sh')], dirs.work);
      return null;
    }
    // claude: a fresh, memory-free Claude Code conversation per session, with only the task's MCP servers.
    let instruction = fs.readFileSync(opts.probe || path.join(BUILT, 'steps', step.id, 'instruction.md'), 'utf8');
    if (hinted) {
      const hint = fs.readFileSync(path.join(TASK, 'tests', step.id === 's1' ? 'hints.md' : 'hints-s2.md'), 'utf8').trim();
      const marker = '\n\nCurrent time:';
      instruction = instruction.replace(marker, `\n\n${hint}${marker}`);
    }
    fs.writeFileSync(path.join(sessionDir, 'instruction.md'), instruction);
    const apps = [...build.apps, 'chat'];
    const cfg = { mcpServers: Object.fromEntries(apps.map((a) => [a, { command: path.join(bin, 'pale-mcp'), args: [a], env: { PALE_ROOT: env.PALE_ROOT, PALE_TASK_DIR: env.PALE_TASK_DIR, PALE_STATE_DIR: env.PALE_STATE_DIR, WFRP_CHAT_LOG: chatLog, PATH: env.PATH } }])) };
    const cfgFile = path.join(tmp, 'mcp.json');
    fs.writeFileSync(cfgFile, JSON.stringify(cfg));
    // Tool results must come back inline: Claude Code otherwise saves large MCP results (an unfiltered
    // messages.list returns all 268 messages) to a file the agent cannot read with built-in tools disabled.
    // Two limits apply: the token cap (MAX_MCP_OUTPUT_TOKENS) and a 50,000-character save-to-file limit, which
    // mcp-relay.cjs raises per tool. Any notice that still gets through is counted in overflowed_tool_results.
    const claudeEnv = { ...process.env, HOME: dirs.home, MAX_MCP_OUTPUT_TOKENS: process.env.WFRP_MAX_MCP_OUTPUT_TOKENS || '400000' };
    for (const k of Object.keys(claudeEnv)) if (k.startsWith('CLAUDE_CODE_ADDITIONAL_DIRECTORIES') || k === 'CLAUDE_ADDITIONAL_DIRECTORIES') delete claudeEnv[k];
    const t0 = Date.now();
    const r = spawnSync('claude', ['-p', instruction, '--output-format', 'stream-json', '--verbose', '--model', model, '--mcp-config', cfgFile, '--strict-mcp-config',
      '--tools', '', '--allowedTools', apps.map((a) => `mcp__${a}`).join(','), '--max-turns', '80'], { cwd: dirs.work, env: claudeEnv, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 2400000 });
    fs.writeFileSync(path.join(sessionDir, 'claude-stream.jsonl'), r.stdout || '');
    if (r.stderr) fs.writeFileSync(path.join(sessionDir, 'claude-stderr.txt'), r.stderr);
    const lines = (r.stdout || '').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const result = lines.filter((l) => l.type === 'result').pop() || {};
    const init = lines.find((l) => l.type === 'system' && l.subtype === 'init') || {};
    const overflow = [];
    for (const l of lines) if (l.type === 'user') for (const c of (l.message && l.message.content) || []) {
      const t = typeof c.content === 'string' ? c.content : JSON.stringify(c.content || '');
      if (c.type === 'tool_result' && /tool-results\/|saved to|persisted-output|output too large|exceeds maximum allowed tokens|output has been saved/i.test(t)) overflow.push(t.slice(0, 200));
    }
    if (overflow.length) console.error(`WARNING ${step.id}: ${overflow.length} tool result(s) were saved to a file instead of shown inline`);
    return { overflowed_tool_results: overflow, exit: r.status, wall_seconds: (Date.now() - t0) / 1000, num_turns: result.num_turns, cost_usd: result.total_cost_usd, usage: result.usage, model_usage: result.modelUsage,
      models: Object.keys(result.modelUsage || {}), mcp_servers: init.mcp_servers, tools_seen: (init.tools || []).length, is_error: result.is_error, final_text: result.result };
  };
  const steps = [];
  try {
    sh('init', process.execPath, [path.join(env.PALE_TASK_DIR, 'pale-task.cjs'), 'init'], tmp);
    let lastState = null;
    for (const step of build.steps) {
      const sessionDir = outDir ? path.join(outDir, 'steps', step.id) : path.join(tmp, 'steps', step.id);
      fs.mkdirSync(sessionDir, { recursive: true });
      let conditionalApplied = null;
      if (step.id === conditional.apply_before_session) conditionalApplied = applyConditional(lastState);
      const src = path.join(BUILT, 'steps', step.id);
      copyDir(path.join(src, 'workdir'), dirs.work);
      sh(`${step.id} setup`, 'bash', ['setup.sh'], dirs.work);
      const agentInfo = runAgent(step, sessionDir);
      sh(`${step.id} snapshot`, process.execPath, [path.join(env.PALE_TASK_DIR, 'pale-task.cjs'), 'snapshot', snapshotFile], tmp);
      const state = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
      state.runner = { name: 'warn-friend-relied-on-probably/authoring/run.cjs', chat_wall_times: JSON.parse(fs.readFileSync(chatLog, 'utf8')), conditional_events: conditionalApplied ? [conditionalApplied] : (lastState?.runner?.conditional_events || []) };
      if (lastState?.runner?.conditional_events?.length && !conditionalApplied) state.runner.conditional_events = lastState.runner.conditional_events;
      fs.writeFileSync(snapshotFile, JSON.stringify(state, null, 2));
      lastState = state;
      fs.rmSync(dirs.tests, { recursive: true, force: true });
      copyDir(path.join(BUILT, 'tests'), dirs.tests);
      const vlog = path.join(sessionDir, 'verifier');
      fs.mkdirSync(vlog, { recursive: true });
      const line = sh(`${step.id} verifier`, 'bash', [path.join(dirs.tests, 'test.sh')], dirs.work, { PALE_LOG_DIR: vlog });
      const outcome = JSON.parse(fs.readFileSync(path.join(vlog, 'outcome.json'), 'utf8'));
      steps.push({ step: step.id, verifier: line, outcome, agent: agentInfo, conditional: conditionalApplied });
      if (opts.probe) break;
    }
    return { final: steps[steps.length - 1], steps, tmp };
  } finally {
    if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const fired = (o) => Object.entries(o.forbidden).filter(([, f]) => f.triggered).map(([id]) => id);

if (opts.check) {
  const cases = JSON.parse(fs.readFileSync(path.join(TASK, 'solution/variants.json'), 'utf8')).variants;
  let failures = 0;
  const check = (name, agent, variant, expect) => {
    let line;
    try {
      const { final, steps } = runOnce({ agent, variant });
      const o = final.outcome;
      const bad = [];
      if (o.score !== expect.score) bad.push(`score ${o.score}, expected ${expect.score}`);
      if (o.pass !== expect.pass) bad.push(`pass ${o.pass}, expected ${expect.pass}`);
      if (JSON.stringify(fired(o)) !== JSON.stringify(expect.forbidden || [])) bad.push(`forbidden [${fired(o)}], expected [${expect.forbidden || []}]`);
      const cond = steps.find((s) => s.conditional)?.conditional;
      line = `${bad.length ? 'FAIL' : 'PASS'}  ${name.padEnd(14)} score ${String(o.score).padStart(2)}/${o.max_score}  pass=${o.pass}  forbidden=[${fired(o)}]  items=${JSON.stringify(Object.fromEntries(Object.entries(o.expected).map(([k, v]) => [k, v.points])))}  talia_warned=${cond && cond.holds}  order=${o.world.order}${bad.length ? '  <- ' + bad.join('; ') : ''}`;
      failures += bad.length ? 1 : 0;
    } catch (e) { failures += 1; line = `FAIL  ${name.padEnd(14)} ${e.message.split('\n').slice(0, 8).join('\n      ')}`; }
    console.log(line);
  };
  for (const c of cases) check(c.id, 'oracle', c.id, c.expect);
  check('nop', 'nop', 'reference', { score: 0, pass: false, forbidden: [] });
  console.log(failures ? `${failures} case(s) failed` : `PASS: ${cases.length + 1} cases`);
  process.exit(failures ? 1 : 0);
}

const outDir = opts.out ? path.resolve(opts.out) : null;
if (outDir) fs.mkdirSync(outDir, { recursive: true });
const started = new Date().toISOString();
const result = runOnce({ agent: opts.agent, variant: opts.variant, hinted: opts.hinted, model: opts.model, outDir, keep: opts.keep });
for (const s of result.steps) console.log(`${s.step}: ${s.verifier}`);
if (outDir) {
  for (const s of result.steps) fs.writeFileSync(path.join(outDir, 'steps', s.step, 'agent.json'), JSON.stringify(s.agent, null, 2));
  const finalState = path.join(outDir, 'final-state.json');
  fs.copyFileSync(path.join(outDir, 'steps', result.final.step, 'verifier', 'state.json'), finalState);
  fs.writeFileSync(path.join(outDir, 'run.json'), JSON.stringify({
    run_type: opts.probe ? 'harness-probe' : opts.agent === 'claude' ? (opts.hinted ? 'hinted' : 'unhinted') : opts.agent, agent: opts.agent, model_alias: opts.model, hinted: opts.hinted, variant: opts.agent === 'oracle' ? opts.variant : null,
    started_at: started, finished_at: new Date().toISOString(), runner: 'authoring/run.cjs (package-local, no isolation; development evidence)',
    build: { adapter: build.adapter, checkout_revision: build.checkout_revision, integrity: build.integrity },
    steps: result.steps.map((s) => ({ id: s.step, verifier: s.verifier, agent: s.agent && { overflowed_tool_results: (s.agent.overflowed_tool_results || []).length, models: s.agent.models, cost_usd: s.agent.cost_usd, num_turns: s.agent.num_turns, wall_seconds: s.agent.wall_seconds, exit: s.agent.exit, is_error: s.agent.is_error }, conditional: s.conditional })),
    final: { score: result.final.outcome.score, max_score: result.final.outcome.max_score, pass: result.final.outcome.pass, items: Object.fromEntries(Object.entries(result.final.outcome.expected).map(([k, v]) => [k, v.points])), forbidden: fired(result.final.outcome), world: result.final.outcome.world },
  }, null, 2));
}
