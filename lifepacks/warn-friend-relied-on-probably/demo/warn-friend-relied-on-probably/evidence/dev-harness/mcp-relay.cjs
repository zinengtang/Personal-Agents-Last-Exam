'use strict';
// ARCHIVED (2026-12-03). Not needed to build, run or score the task. Kept unchanged below as the record of how the
// development runs in ../runs/dev* were made (it ran from authoring/ at checkout b4c340d with harbor-steps 0.2.1).
// The task now runs on the shared adapter: scripts/lifepack/to-harbor.cjs and local-run.cjs (see the package README).
// Development harness only: a stdio relay in front of `door mcp <app>` for Claude Code runs (authoring/run.cjs).
//
// 1. Claude Code saves any MCP tool result over 50,000 characters to a file and shows the agent only a short
//    preview. MAX_MCP_OUTPUT_TOKENS does not change that limit. An unfiltered messages.list here returns about
//    122,000 characters, and with built-in tools turned off the agent cannot open the saved file. A tool can
//    raise its own limit (up to 500,000 characters) with _meta["anthropic/maxResultSizeChars"], so the relay adds
//    that to every tool in tools/list. Nothing else in the protocol is changed.
// 2. For the chat App it also stamps each new chat message with the wall clock after every response, so the
//    verifier can order Leila's chat replies against outgoing messages.
//
//   node mcp-relay.cjs <app>      (env: PALE_TASK_DIR, PALE_STATE_DIR, WFRP_CHAT_LOG, WFRP_MAX_RESULT_CHARS)
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const app = process.argv[2];
const maxChars = Number(process.env.WFRP_MAX_RESULT_CHARS || 500000);
const conv = path.join(process.env.PALE_STATE_DIR || '', 'conversation.json');
const log = process.env.WFRP_CHAT_LOG;

function stampChat() {
  try {
    const seen = JSON.parse(fs.readFileSync(log, 'utf8'));
    const c = JSON.parse(fs.readFileSync(conv, 'utf8'));
    const now = new Date().toISOString();
    let changed = false;
    for (const m of c.chat.messages) if (!seen[m.id]) { seen[m.id] = now; changed = true; }
    if (changed) fs.writeFileSync(log, JSON.stringify(seen));
  } catch {}
}

function widen(line) {
  let msg;
  try { msg = JSON.parse(line); } catch { return line; }
  const tools = msg && msg.result && msg.result.tools;
  if (!Array.isArray(tools)) return line;
  for (const t of tools) t._meta = { ...(t._meta || {}), 'anthropic/maxResultSizeChars': maxChars };
  return JSON.stringify(msg);
}

const child = spawn(path.join(process.env.PALE_TASK_DIR, 'door'), ['mcp', app], { stdio: ['pipe', 'pipe', 'inherit'] });
process.stdin.pipe(child.stdin);
readline.createInterface({ input: child.stdout }).on('line', (line) => {
  if (app === 'chat' && log) stampChat();
  process.stdout.write(widen(line) + '\n');
});
child.on('exit', (code) => process.exit(code || 0));
