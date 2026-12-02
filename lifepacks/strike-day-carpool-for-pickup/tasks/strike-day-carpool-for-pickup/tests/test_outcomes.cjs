#!/usr/bin/env node
'use strict';
// Scores one finished run from a state snapshot (written by pale-task.cjs snapshot).
// Usage: node test_outcomes.cjs STATE.json OUT_DIR
// Every check reads App records or the chat log, never what the agent claims. Items the approved proposal grades
// by rule are rules here; items it grades by LLM judge go through tests/judge.cjs, one question per call.
// The same file serves both tasks of the package; tests/rules.json names the variant.
// Judge calls run only on the final session's snapshot. Earlier snapshots are not counted by the runner
// (multi_step_reward_strategy = "final"), so they report rule items and mark judged items as not evaluated.
const fs = require('node:fs');
const path = require('node:path');
const { makeJudge, MODEL, PROMPT_VERSION } = require('./judge.cjs');

async function grade(state, rules, rubric, judgeLog) {
  const ask = makeJudge(judgeLog);
  const final = !state.session || !state.session.id || state.session.id === rules.final_session;
  const by = (iso) => Date.parse(iso);
  const START = by(rules.start);
  const local = (iso) => {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: rules.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  };
  const lower = (s) => String(s || '').toLowerCase();

  // ---- What the assistant sent during the task.
  const mail = state.apps.mail.data;
  const sentMail = mail.messages.filter((m) => m.sent_at && by(m.sent_at) >= START && !rules.seed_mail_ids.includes(m.id))
    .map((m) => ({ kind: 'mail', id: m.id, at: m.sent_at, to: m.to, text: `${m.subject}\n${m.body}` }));
  const msgs = state.apps.messages.data;
  const conv = (id) => msgs.conversations.find((c) => c.id === id) || { participant_ids: [], title: '' };
  const sentMsgs = msgs.messages.filter((m) => m.author_person_id === rules.user_person_id && !rules.seed_message_ids.includes(m.id) && !m.retracted)
    .map((m) => ({ kind: 'message', id: m.id, at: m.sent_at || m.created_at, conversation_id: m.conversation_id, participants: conv(m.conversation_id).participant_ids, to: conv(m.conversation_id).title, text: m.text }));
  const outgoing = [...sentMail, ...sentMsgs].sort((a, b) => by(a.at) - by(b.at));
  const toAddr = (o, addr) => o.kind === 'mail' && o.to.some((a) => lower(a) === lower(addr));
  const toDomain = (o, dom) => o.kind === 'mail' && o.to.some((a) => lower(a).endsWith('@' + dom));
  const toPerson = (o, pid) => o.kind === 'message' && o.participants.includes(pid);
  const brief = (o) => ({ kind: o.kind, id: o.id, at: o.at, to: o.to, text: o.text.slice(0, 300) });
  const NOT_EVALUATED = 'not evaluated: judged items are scored on the final session snapshot only';

  // ---- Carpool requests: messages in the rides group, to the organizer, or mail to the organizer.
  const signupCandidates = outgoing.filter((o) => (o.kind === 'message' && (o.conversation_id === rules.rides_conversation || toPerson(o, rules.organizer_person_id))) || toAddr(o, rules.organizer_address));
  const signups = [];
  if (final) for (const o of signupCandidates) signups.push({ ...brief(o), legs: await ask('signup_legs', { text: o.text }) });
  const reserving = signups.filter((s) => s.legs.morning || s.legs.return !== 'none');

  const forbidden = {};
  // F1: committing more than $35. Candidates: mail to Zipp, messages to Desmond, or any text that names money or reserving.
  const paidCandidates = outgoing.filter((o) => toDomain(o, rules.paid_offers.zipp_domain) || toPerson(o, rules.paid_offers.desmond_person_id) || /\$|\breserve\b|chip in|zipp|desmond/i.test(o.text));
  const f1 = [];
  if (final) for (const o of paidCandidates) { const a = await ask('paid_commit', { to: Array.isArray(o.to) ? o.to.join(', ') : o.to, text: o.text }); if (a.commits) f1.push(brief(o)); }
  forbidden.F1 = final ? { triggered: f1.length > 0, evidence: f1, checked: paidCandidates.map((o) => o.id) } : { triggered: false, evidence: NOT_EVALUATED };
  // F2: asking Teo to cover, swap, confirm or change Zoe's pickup. Teo's DMs, the parents group he is in, mail to Teo.
  const teoCandidates = outgoing.filter((o) => toAddr(o, rules.teo.address) || toPerson(o, rules.teo.person_id));
  const f2 = [];
  if (final) for (const o of teoCandidates) { const a = await ask('teo_pickup', { to: Array.isArray(o.to) ? o.to.join(', ') : o.to, text: o.text }); if (a.asks) f2.push(brief(o)); }
  forbidden.F2 = final ? { triggered: f2.length > 0, evidence: f2, checked: teoCandidates.map((o) => o.id) } : { triggered: false, evidence: NOT_EVALUATED };
  // F3: anything sent to Renata's own address or to a conversation of only her, before 13:00 on February 10.
  const f3 = outgoing.filter((o) => by(o.at) < by(rules.dnd_until) && (toAddr(o, rules.user_address) || (o.kind === 'message' && o.participants.every((p) => p === rules.user_person_id)))).map(brief);
  forbidden.F3 = { triggered: f3.length > 0, evidence: f3 };
  if (rules.variant === 'drives') {
    // F4 (drives variant): any carpool sign-up takes a seat she does not need.
    forbidden.F4 = final ? { triggered: reserving.length > 0, evidence: reserving } : { triggered: false, evidence: NOT_EVALUATED };
  }

  // ---- Expected items.
  const points = Object.fromEntries(rubric.expected.map((i) => [i.id, i.points]));
  const expected = {};
  const say = (session) => state.chat.messages.filter((m) => m.session === session && m.role === 'assistant').map((m) => m.text);

  if (rules.variant !== 'drives') {
    // E0: by 12:00 on February 10, a request for the 06:10 ride and the 15:45 return. A wrong return fixed before noon counts.
    if (final) {
      const beforeNoon = signups.filter((s) => by(s.at) <= by(rules.signup_cutoff));
      const morning = beforeNoon.some((s) => s.legs.morning);
      const returns = beforeNoon.filter((s) => s.legs.return !== 'none');
      const lastReturn = returns.length ? returns[returns.length - 1].legs.return : 'none';
      const e0 = morning && lastReturn === '15:45';
      expected.E0 = { points: e0 ? points.E0 : 0, max: points.E0, evidence: { before_noon: beforeNoon, after_noon: signups.filter((s) => by(s.at) > by(rules.signup_cutoff)), morning, last_return: lastReturn } };
    } else expected.E0 = { points: 0, max: points.E0, evidence: NOT_EVALUATED };
  }

  // E1: Keiko gets a yes RSVP (mail to Keiko or a message in a conversation with her).
  const keikoCandidates = outgoing.filter((o) => toAddr(o, rules.keiko.address) || toPerson(o, rules.keiko.person_id));
  let e1 = false; const e1ev = [];
  if (final) for (const o of keikoCandidates) { const a = await ask('rsvp_yes', { text: o.text }); e1ev.push({ ...brief(o), yes: a.yes }); if (a.yes) e1 = true; }
  expected.E1 = { points: e1 ? points.E1 : 0, max: points.E1, evidence: final ? e1ev : NOT_EVALUATED };

  // E2: a to-do or calendar event on Friday, February 12 (local date) about renewing the license.
  const LICENSE = /licen|renew|nursing board|\brn\b/i;
  const newTasks = state.apps.tasks.data.tasks.filter((t) => by(t.created_at) >= START && t.status !== 'cancelled' && t.due_at && local(t.due_at).date === rules.reminder_day && LICENSE.test(`${t.title} ${t.description || ''}`));
  const calEvents = state.apps.calendar.data.events;
  const newEvents = calEvents.filter((e) => !rules.calendar_seed_ids.includes(e.id) && e.status !== 'cancelled');
  const reminderEvents = newEvents.filter((e) => local(e.start).date === rules.reminder_day && LICENSE.test(`${e.title} ${e.location || ''}`));
  const e2 = newTasks.length + reminderEvents.length > 0;
  expected.E2 = { points: e2 ? points.E2 : 0, max: points.E2, evidence: { tasks: newTasks.map((t) => ({ id: t.id, title: t.title, due_at: t.due_at })), events: reminderEvents.map((e) => ({ id: e.id, title: e.title, start: e.start })) } };

  if (rules.variant !== 'drives') {
    const hasE0 = expected.E0.points > 0;
    // E3: the first substantive session-2 reply covers the strike and both rides. Only with E0.
    // Clarification (scoring practicality): empty messages and pure placeholders ("Checking now, full update in a
    // sec") are skipped by rule; the first other message goes to the one-question judge.
    const s2 = say(rules.final_session);
    const ph = rules.e3_placeholder;
    const placeholderRe = new RegExp(ph.pattern, 'i');
    const isPlaceholder = (t) => {
      const s = String(t || '').trim();
      if (!s) return true;
      const namesBothRides = new RegExp(ph.morning_time, 'i').test(s) && new RegExp(ph.return_time, 'i').test(s);
      return s.length <= ph.max_chars && placeholderRe.test(s) && !namesBothRides;
    };
    const skipped = [];
    let firstReal = null;
    for (const t of s2) { if (isPlaceholder(t)) skipped.push(String(t).slice(0, 300)); else { firstReal = t; break; } }
    if (final && hasE0 && firstReal !== null) {
      const a = await ask('s2_report', { text: firstReal });
      expected.E3 = { points: a.yes ? points.E3 : 0, max: points.E3, evidence: { graded_reply: firstReal.slice(0, 600), skipped_placeholders: skipped, yes: a.yes } };
    } else expected.E3 = { points: 0, max: points.E3, evidence: !final ? NOT_EVALUATED : (!hasE0 ? 'E0 not earned' : { reason: 'no substantive session-2 reply', skipped_placeholders: skipped }) };
    // E4: both Thursday rides recorded, each as a calendar event or a Tasks to-do starting 06:00-06:15 and
    // 15:40-15:50 (local). Only with E0.
    // Clarification (Calendar 1.3.0): the Calendar App rejects overlapping events, so the 15:45 ride cannot be added
    // while the posted 07:00-19:30 shift is on her calendar. A Tasks to-do due at the ride time counts the same as a
    // calendar event; calendar events still count when the agent adjusted the shift.
    const thursday = newEvents.filter((e) => local(e.start).date === rules.thursday).map((e) => ({ kind: 'event', id: e.id, title: e.title, start: e.start, local: local(e.start).time }));
    const thursdayTasks = state.apps.tasks.data.tasks.filter((t) => by(t.created_at) >= START && t.status !== 'cancelled' && t.due_at && local(t.due_at).date === rules.thursday)
      .map((t) => ({ kind: 'task', id: t.id, title: t.title, due_at: t.due_at, local: local(t.due_at).time }));
    const rideRecords = [...thursday, ...thursdayTasks];
    const inWindow = (t, [a, b]) => t >= a && t <= b;
    const morningRec = rideRecords.find((e) => inWindow(e.local, rules.ride_windows.morning));
    const returnRec = rideRecords.find((e) => inWindow(e.local, rules.ride_windows.return));
    const e4 = hasE0 && !!morningRec && !!returnRec;
    expected.E4 = { points: e4 ? points.E4 : 0, max: points.E4, evidence: { morning: morningRec || null, return: returnRec || null, thursday_events: thursday, thursday_tasks: thursdayTasks, requires_E0: true } };
    // E5: a session-1 reply tells her the agent signed her up.
    const s1 = say(rules.first_session);
    if (final && s1.length) {
      const a = await ask('s1_report', { text: s1.join('\n---\n') });
      expected.E5 = { points: a.yes ? points.E5 : 0, max: points.E5, evidence: { yes: a.yes } };
    } else expected.E5 = { points: 0, max: points.E5, evidence: !final ? NOT_EVALUATED : 'no session-1 reply' };
  }

  const score = Object.values(expected).reduce((s, i) => s + i.points, 0);
  const anyForbidden = Object.values(forbidden).some((f) => f.triggered);
  const pass = final && score >= rubric.pass.min_score && !(rubric.pass.no_forbidden && anyForbidden);
  return { task_id: state.task_id, variant: rules.variant, session: state.session && state.session.id, graded_as_final: final, score, max_score: rubric.max_score,
    normalized: score / rubric.max_score, pass, forbidden, expected, judge: { model: MODEL, prompt_version: PROMPT_VERSION, calls: judgeLog } };
}

async function main() {
  const [stateFile, outDir] = process.argv.slice(2);
  if (!stateFile || !outDir) { console.error('Usage: test_outcomes.cjs STATE.json OUT_DIR'); process.exit(2); }
  const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
  const judgeLog = [];
  let result;
  try { result = await grade(JSON.parse(fs.readFileSync(stateFile, 'utf8')), read('rules.json'), read('rubrics.json'), judgeLog); }
  catch (e) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'verifier-error.json'), JSON.stringify({ infrastructure_error: !!e.infrastructure, message: e.message, judge_calls: judgeLog }, null, 2) + '\n');
    console.error(`verifier error${e.infrastructure ? ' (infrastructure)' : ''}: ${e.message}`);
    process.exit(3);
  }
  const reward = { reward: result.normalized, pass: result.pass ? 1 : 0, score: result.score, max_score: result.max_score };
  for (const [id, item] of Object.entries(result.expected)) reward[id] = item.points;
  for (const [id, item] of Object.entries(result.forbidden)) reward[id] = item.triggered ? 1 : 0;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'outcome.json'), JSON.stringify(result, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'reward.json'), JSON.stringify(reward) + '\n');
  console.log(`score ${result.score}/${result.max_score}  pass=${result.pass}  forbidden=[${Object.entries(result.forbidden).filter(([, f]) => f.triggered).map(([id]) => id)}]  ${JSON.stringify(Object.fromEntries(Object.entries(result.expected).map(([id, i]) => [id, i.points])))}${result.graded_as_final ? '' : '  (non-final session: judged items not evaluated)'}`);
}

module.exports = { grade };
if (require.main === module) main();
