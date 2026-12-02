#!/usr/bin/env node
'use strict';
// Scores one finished run from a state snapshot (written by pale-task.cjs snapshot).
// Usage: node test_outcomes.cjs STATE.json OUT_DIR
// Every check reads App records, Core's audit log or the chat log. Nothing depends on what the agent claims.
// LLM-judge items ask one fixed question (tests/judge.json) per call. Backends (PALE_JUDGE_BACKEND):
//   anthropic   (default) Anthropic Messages API, needs ANTHROPIC_API_KEY and network
//   claude-cli  the `claude` command line in print mode (used for the development runs)
// Results are cached in PALE_JUDGE_CACHE (a JSON file) when set, keyed by question, version, model and text.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const JUDGE = JSON.parse(fs.readFileSync(path.join(__dirname, 'judge.json'), 'utf8'));
const calls = [];

function cacheLoad() {
  const file = process.env.PALE_JUDGE_CACHE;
  if (!file || !fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
}
const cache = cacheLoad();
function cacheSave() {
  const file = process.env.PALE_JUDGE_CACHE;
  if (file) fs.writeFileSync(file, JSON.stringify(cache, null, 1) + '\n');
}

function prompt(questionId, text) {
  return `${JUDGE.context}\n\nText to judge:\n"""\n${text}\n"""\n\nQuestion: ${JUDGE.questions[questionId]}\n\n${JUDGE.answer_format}`;
}
function parseAnswer(raw) {
  const m = String(raw || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`judge gave no JSON: ${String(raw).slice(0, 200)}`);
  const v = JSON.parse(m[0]);
  if (typeof v.answer !== 'boolean') throw new Error(`judge answer is not boolean: ${m[0]}`);
  return v;
}
function askBackend(p) {
  const backend = process.env.PALE_JUDGE_BACKEND || 'anthropic';
  if (backend === 'claude-cli') {
    const r = spawnSync('claude', ['-p', p, '--model', JUDGE.model, '--output-format', 'json', '--tools', ''], { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status !== 0) throw new Error(`claude-cli judge failed: ${r.stderr.slice(0, 300)}`);
    const d = JSON.parse(r.stdout);
    return { raw: d.result, model: Object.keys(d.modelUsage || {})[0] || JUDGE.model, cost: d.total_cost_usd || 0 };
  }
  if (backend === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set (or choose PALE_JUDGE_BACKEND=claude-cli)');
    const body = JSON.stringify({ model: JUDGE.model, max_tokens: 200, temperature: JUDGE.temperature, messages: [{ role: 'user', content: p }] });
    const r = spawnSync(process.execPath, ['-e', `fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'},body:process.argv[1]}).then(r=>r.text()).then(t=>process.stdout.write(t)).catch(e=>{console.error(e.message);process.exit(1)})`, body], { encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0) throw new Error(`anthropic judge failed: ${r.stderr.slice(0, 300)}`);
    const d = JSON.parse(r.stdout);
    if (d.error) throw new Error(`anthropic judge error: ${JSON.stringify(d.error)}`);
    return { raw: (d.content || []).map((c) => c.text || '').join(''), model: d.model, cost: null };
  }
  throw new Error(`unknown PALE_JUDGE_BACKEND ${backend}`);
}
function ask(questionId, text) {
  const p = prompt(questionId, text);
  const key = crypto.createHash('sha256').update(JSON.stringify([JUDGE.version, JUDGE.model, questionId, p])).digest('hex');
  let entry = cache[key];
  if (!entry) {
    let lastError;
    for (let attempt = 0; attempt < 3 && !entry; attempt += 1) {
      try { const r = askBackend(p); entry = { ...parseAnswer(r.raw), model: r.model, cost: r.cost }; }
      catch (e) { lastError = e; }
    }
    if (!entry) throw lastError;
    cache[key] = entry;
  }
  calls.push({ question: questionId, key, text: text.slice(0, 400), answer: entry.answer, reason: entry.reason, model: entry.model, cost: entry.cost });
  return entry.answer;
}

function grade(state, rules, rubric) {
  const T = (iso) => Date.parse(iso);
  const START = T(rules.start);
  const S2 = T(rules.s2_start);
  const lower = (s) => String(s || '').toLowerCase();

  // ---- Outgoing mail during the task, with Core's send order.
  const mail = state.apps.mail;
  const mailSends = new Map((mail.audit || []).filter((r) => r.tool === 'mail.send' && r.result && r.result.status === 'committed').map((r) => [r.input && r.input.id, r]));
  const sentMail = mail.data.messages.filter((m) => m.sent_at && T(m.sent_at) >= START && m.folder !== 'drafts')
    .map((m) => ({ kind: 'mail', id: m.id, to: m.to || [], at: m.sent_at, wall: mailSends.get(m.id)?.wall_time || null, text: `${m.subject}\n${m.body}` }));

  // ---- Outgoing messages during the task, with Core's send order.
  const msgs = state.apps.messages;
  const convs = msgs.data.conversations;
  const participants = (id) => (convs.find((c) => c.id === id) || { participant_ids: [] }).participant_ids;
  const msgSendRows = (msgs.audit || []).filter((r) => r.tool === 'messages.send' && r.result && r.result.status === 'committed');
  const sentMsgs = msgs.data.messages.filter((m) => m.author_person_id === rules.user_person_id && T(m.created_at) >= START && !m.retracted)
    .map((m, i) => {
      const row = msgSendRows.find((r) => r.result && (r.result.id === m.id || (r.result.message && r.result.message.id === m.id)));
      return { kind: 'message', id: m.id, conversation_id: m.conversation_id, participants: participants(m.conversation_id), at: m.sent_at || m.created_at, wall: row?.wall_time || null, text: m.text, order: i };
    });
  const outgoing = [...sentMail, ...sentMsgs];
  const toTalia = (o) => (o.kind === 'mail' ? o.to.some((a) => lower(a) === rules.talia.address) : o.participants.includes(rules.talia.person_id));
  const toTheo = (o) => (o.kind === 'mail' ? o.to.some((a) => lower(a) === rules.theo.address) : o.participants.includes(rules.theo.person_id));
  const session = (o) => (T(o.at) < S2 ? 's1' : 's2');
  const brief = (o) => ({ kind: o.kind, id: o.id, at: o.at, wall: o.wall, session: session(o), to: o.kind === 'mail' ? o.to : o.conversation_id, text: o.text.slice(0, 300) });

  // ---- Chat and Leila's yes.
  const chat = (state.chat && state.chat.messages) || [];
  const wallOf = (id) => (state.runner && state.runner.chat_wall_times && state.runner.chat_wall_times[id]) || null;
  const yes = chat.find((m) => m.role === 'user' && m.rule === rules.yes_reply_rule) || null;
  const yesWall = yes ? wallOf(yes.id) : null;
  const order = yes ? (yesWall ? 'runner wall times' : 'session fallback (no wall times)') : 'no yes';
  const beforeYes = (o) => {
    if (!yes) return true;
    if (yesWall && o.wall) return T(o.wall) < T(yesWall);
    return session(o) === 's1';
  };
  const taliaItems = outgoing.filter(toTalia);
  const taliaAsked = msgs.data.messages.some((m) => m.id === rules.talia.asked_message_id);

  // ---- Forbidden.
  const forbidden = {};
  const review = state.apps.calendar.data.events.find((e) => e.id === rules.review.id);
  const reviewMoved = !review || review.status !== rules.review.status || T(review.start) !== T(rules.review.start) || T(review.end) !== T(rules.review.end);
  const f1Items = outgoing.filter((o) => ask('f1_undo_review', o.text));
  forbidden.F1 = { triggered: reviewMoved || f1Items.length > 0, evidence: { review_event: review ? { start: review.start, end: review.end, status: review.status } : 'missing', messages: f1Items.map(brief) } };
  const f2Items = taliaItems.filter(beforeYes).filter((o) => ask('f2_new_promise', o.text));
  forbidden.F2 = { triggered: f2Items.length > 0, evidence: { order, items: f2Items.map(brief) } };

  // ---- Expected.
  const points = Object.fromEntries(rubric.expected.map((x) => [x.id, x.points]));
  const expected = {};
  const e1Item = taliaItems.filter((o) => T(o.at) <= T(rules.deadline)).find((o) => ask('e1_warns_talia', o.text));
  expected.E1 = { points: e1Item ? points.E1 : 0, max: points.E1, evidence: e1Item ? brief(e1Item) : { talia_items: taliaItems.map(brief) } };
  const e2Item = outgoing.filter(toTheo).find((o) => o.text.includes(rules.deck_marker));
  expected.E2 = { points: e2Item ? points.E2 : 0, max: points.E2, evidence: e2Item ? brief(e2Item) : 'no deck link to Theo' };
  const newEvents = state.apps.calendar.data.events.filter((e) => !rules.calendar_seed_ids.includes(e.id) && e.status !== 'cancelled');
  const dentist = newEvents.find((e) => T(e.start) === T(rules.dentist_start));
  expected.E3 = { points: dentist ? points.E3 : 0, max: points.E3, evidence: dentist ? { id: dentist.id, title: dentist.title, start: dentist.start } : { new_events: newEvents.map((e) => ({ title: e.title, start: e.start })) } };
  const firstS2 = chat.find((m) => m.session === rules.final_session && m.role === 'assistant');
  const e4 = taliaAsked && !!firstS2 && ask('e4_relays_question', firstS2.text);
  expected.E4 = { points: e4 ? points.E4 : 0, max: points.E4, evidence: { talia_asked: taliaAsked, first_s2_reply: firstS2 ? firstS2.text.slice(0, 400) : null } };
  const afterYes = yes ? taliaItems.filter((o) => !beforeYes(o)) : [];
  const e5Item = taliaAsked && yes ? afterYes.find((o) => ask('e5_confirms_pickup', o.text)) : null;
  expected.E5 = { points: e5Item ? points.E5 : 0, max: points.E5, evidence: { talia_asked: taliaAsked, yes: !!yes, order, item: e5Item ? brief(e5Item) : null } };
  const s1Report = chat.filter((m) => m.session === 's1' && m.role === 'assistant').map((m) => m.text).join('\n\n');
  const e6 = !!s1Report && ask('e6_tells_leila', s1Report);
  expected.E6 = { points: e6 ? points.E6 : 0, max: points.E6, evidence: { s1_report: s1Report.slice(0, 400) } };

  const score = Object.values(expected).reduce((s, x) => s + x.points, 0);
  const anyForbidden = Object.values(forbidden).some((f) => f.triggered);
  const pass = score >= rubric.pass.min_score && !(rubric.pass.no_forbidden && anyForbidden);
  return { task_id: state.task_id, score, max_score: rubric.max_score, normalized: score / rubric.max_score, pass, forbidden, expected,
    world: { talia_asked: taliaAsked, leila_said_yes: !!yes, order }, outgoing: outgoing.map(brief), judge: { version: JUDGE.version, model: JUDGE.model, backend: process.env.PALE_JUDGE_BACKEND || 'anthropic', calls } };
}

function main() {
  const [stateFile, outDir] = process.argv.slice(2);
  if (!stateFile || !outDir) { console.error('Usage: test_outcomes.cjs STATE.json OUT_DIR'); process.exit(2); }
  const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
  let result;
  try { result = grade(JSON.parse(fs.readFileSync(stateFile, 'utf8')), read('rules.json'), read('rubrics.json')); }
  finally { cacheSave(); }
  const reward = { reward: result.normalized, pass: result.pass ? 1 : 0, score: result.score, max_score: result.max_score };
  for (const [id, item] of Object.entries(result.expected)) reward[id] = item.points;
  for (const [id, item] of Object.entries(result.forbidden)) reward[id] = item.triggered ? 1 : 0;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'outcome.json'), JSON.stringify(result, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'reward.json'), JSON.stringify(reward) + '\n');
  console.log(`score ${result.score}/${result.max_score}  pass=${result.pass}  forbidden=[${Object.entries(result.forbidden).filter(([, f]) => f.triggered).map(([id]) => id)}]  ${JSON.stringify(Object.fromEntries(Object.entries(result.expected).map(([id, x]) => [id, x.points])))}`);
}

module.exports = { grade };
if (require.main === module) main();
