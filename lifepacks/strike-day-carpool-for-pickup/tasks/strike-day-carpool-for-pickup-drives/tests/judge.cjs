'use strict';
// Fixed LLM-judge questions for the items the approved proposal grades by judgement.
// One question per call. Prompts and their version live in judge-prompts.json; every call is logged with the
// prompt ID, prompt version, model, input SHA-256 and the parsed answer, so a run can be audited and repeated.
//
// Backends (choose with PALE_JUDGE_BACKEND):
//   claude-cli  the `claude` command line in print mode, no tools, isolated HOME (default when `claude` is on PATH)
//   anthropic   the Messages API with ANTHROPIC_API_KEY
// PALE_JUDGE_MODEL selects the exact model ID (default below). There is no silent fallback: when no backend is
// available the verifier fails as an infrastructure error instead of scoring without the judge.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const PROMPTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'judge-prompts.json'), 'utf8'));
const MODEL = process.env.PALE_JUDGE_MODEL || PROMPTS.default_model;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function backend() {
  const chosen = process.env.PALE_JUDGE_BACKEND;
  if (chosen) return chosen;
  const which = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  if (which.status === 0) return 'claude-cli';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return null;
}

function render(id, vars) {
  const p = PROMPTS.prompts[id];
  if (!p) throw new Error(`unknown judge prompt ${id}`);
  let text = p.template;
  for (const [k, v] of Object.entries(vars)) text = text.split(`{{${k}}}`).join(String(v));
  if (/\{\{\w+\}\}/.test(text)) throw new Error(`judge prompt ${id}: unfilled variable`);
  return { text, version: PROMPTS.version, answer_keys: p.answer_keys };
}

function parseAnswer(raw, keys) {
  const m = String(raw).match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`judge returned no JSON: ${String(raw).slice(0, 200)}`);
  const obj = JSON.parse(m[0]);
  for (const k of keys) if (!(k in obj)) throw new Error(`judge answer lacks "${k}": ${m[0]}`);
  return obj;
}

function callCli(prompt) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pale-judge-'));
  try {
    const r = spawnSync('claude', ['-p', prompt, '--output-format', 'json', '--model', MODEL, '--tools', '', '--strict-mcp-config'], {
      encoding: 'utf8', cwd: home, env: { ...process.env, HOME: home }, timeout: 240000, maxBuffer: 16 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`claude exited ${r.status}: ${(r.stderr || r.stdout || '').slice(0, 300)}`);
    const out = JSON.parse(r.stdout);
    const models = out.modelUsage ? Object.keys(out.modelUsage) : [];
    return { raw: out.result, models, cost_usd: out.total_cost_usd || 0 };
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
}

async function callApi(prompt) {
  const res = await fetch(`${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 200, temperature: 0, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error(`judge API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  return { raw: body.content.map((c) => c.text || '').join(''), models: [body.model], cost_usd: null };
}

function makeJudge(log) {
  const which = backend();
  const cache = new Map();
  return async function ask(id, vars) {
    if (!which) throw Object.assign(new Error('No judge backend: install the claude CLI or set ANTHROPIC_API_KEY (see tests/judge.cjs).'), { infrastructure: true });
    const { text, version, answer_keys } = render(id, vars);
    const key = sha(`${MODEL}\n${text}`);
    if (cache.has(key)) return cache.get(key);
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const r = which === 'anthropic' ? await callApi(text) : callCli(text);
        const answer = parseAnswer(r.raw, answer_keys);
        log.push({ prompt_id: id, prompt_version: version, backend: which, model_requested: MODEL, models_used: r.models, input_sha256: key, attempt, answer, cost_usd: r.cost_usd });
        cache.set(key, answer);
        return answer;
      } catch (e) { lastError = e; }
    }
    throw Object.assign(new Error(`judge ${id} failed after 3 attempts: ${lastError.message}`), { infrastructure: true });
  };
}

module.exports = { makeJudge, MODEL, PROMPT_VERSION: PROMPTS.version };
