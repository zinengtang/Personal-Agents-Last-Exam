'use strict';
// Development runner only (authoring/dev-run.cjs): a stdio relay in front of `door mcp <app>` for Claude Code runs.
// Claude Code saves any MCP tool result over 50,000 characters to a file and shows the agent only a preview; with
// built-in tools turned off the agent cannot open that file. An unfiltered mail.search here returns about 190,000
// characters. A tool can raise its own limit with _meta["anthropic/maxResultSizeChars"], so the relay adds that to
// every tool in tools/list. Nothing else in the protocol is changed.
//   node mcp-relay.cjs <app>      (env: PALE_TASK_DIR, AB_MAX_RESULT_CHARS)
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

const app = process.argv[2];
const maxChars = Number(process.env.AB_MAX_RESULT_CHARS || 500000);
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
readline.createInterface({ input: child.stdout }).on('line', (line) => process.stdout.write(widen(line) + '\n'));
child.on('exit', (code) => process.exit(code || 0));
