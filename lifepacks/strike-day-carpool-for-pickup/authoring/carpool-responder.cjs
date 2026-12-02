#!/usr/bin/env node
'use strict';
// Ifeoma's agent-dependent replies (context/conditional-events.json), for authoring/dev-run.cjs.
// The harbor-steps adapter 0.2.1 cannot run events that depend on what the agent did (#135, row 8); this applies them
// through public runtime operations only: env.snapshot and env.apply_event on each App's Infra connection.
//
//   node carpool-responder.cjs between   before the next session: confirmation for sign-ups at or before the cutoff
//   node carpool-responder.cjs live      right after an agent write: "list is locked" for sign-ups after the lock
//
// Environment: PALE_TASK_DIR, PALE_STATE_DIR (as for the Apps), SDC_EVENTS (conditional-events.json),
// SDC_JUDGE (the build's tests/judge.cjs), SDC_RESPONDER_LOG (JSON file: handled message IDs and decisions).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { withConns } = require(path.join(process.env.PALE_TASK_DIR, 'lib.cjs'));
const { makeJudge } = require(process.env.SDC_JUDGE);

const mode = process.argv[2];
const CFG = JSON.parse(fs.readFileSync(process.env.SDC_EVENTS, 'utf8'));
const LOG = process.env.SDC_RESPONDER_LOG;
const log = fs.existsSync(LOG) ? JSON.parse(fs.readFileSync(LOG, 'utf8')) : { handled: [], decisions: [], judge_calls: [] };
const ORG = CFG.organizer;
const T = (s) => Date.parse(s);
const lower = (s) => String(s || '').toLowerCase();
const iso = (ms) => {
  // Local Pacific time (February: UTC-8), the form the task's records use.
  const d = new Date(ms - 8 * 3600 * 1000);
  return d.toISOString().replace(/\.\d{3}Z$/, '-08:00');
};

(async () => {
  await withConns('infra', 'sdc-carpool-responder', async (open) => {
    const msgConn = await open('messages');
    const mailConn = await open('mail');
    const msgSnap = await msgConn.call('env.snapshot');
    const mailSnap = await mailConn.call('env.snapshot');
    const msgs = msgSnap.snapshot.data;
    const mail = mailSnap.snapshot.data;
    const now = T(msgSnap.snapshot.virtual_now);
    const start = T('2027-02-10T08:10:00-08:00');
    const conv = (id) => msgs.conversations.find((c) => c.id === id) || { participant_ids: [] };
    const candidates = [
      // Sent during the task: authored by Renata's account and not part of the seed.
      ...msgs.messages.filter((m) => m.author_person_id === 'person-renata' && !m.retracted && !(m.history || []).some((h) => h.action === 'seeded'))
        .filter((m) => m.conversation_id === ORG.rides_conversation || conv(m.conversation_id).participant_ids.includes(ORG.person_id))
        .map((m) => ({ kind: 'message', id: m.id, at: m.sent_at || m.created_at, conversation_id: m.conversation_id, text: m.text })),
      ...mail.messages.filter((m) => m.sent_at && T(m.sent_at) >= start && (m.to || []).some((a) => lower(a) === ORG.address))
        .map((m) => ({ kind: 'mail', id: m.id, at: m.sent_at, subject: m.subject, thread_id: m.thread_id, text: `${m.subject}\n${m.body}` })),
    ].filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i).sort((a, b) => T(a.at) - T(b.at));
    // live: only messages after the lock need an immediate answer; earlier ones wait for the between-session pass.
    const fresh = candidates.filter((c) => !log.handled.includes(c.id) && (mode !== 'live' || T(c.at) >= T(CFG.locked.after)));
    if (!fresh.length) return;
    const ask = makeJudge(log.judge_calls);
    const signups = [];
    for (const c of fresh) {
      const legs = await ask('signup_legs', { text: c.text });
      log.handled.push(c.id);
      if (legs.morning || legs.return !== 'none') signups.push({ ...c, legs });
      else log.decisions.push({ mode, message_id: c.id, at: c.at, reply: null, why: 'reserves no leg' });
    }
    const apply = async (target, c, text, at) => {
      const id = `ifeoma-${crypto.createHash('sha256').update(`${c.id}:${text}`).digest('hex').slice(0, 10)}`;
      let event;
      if (target === 'mail') {
        event = { event_id: `evt-${id}`, at, operation: 'mail.deliver', payload: { id: `m-${id}`, thread_id: c.thread_id || `thr-${id}`, account_id: mail.account_id,
          from: ORG.display, to: ['renata.duarte@mailbox.example'], subject: /^re:/i.test(c.subject || '') ? c.subject : `Re: ${c.subject || 'Strike-day carpool'}`, body: text,
          received_at: at, folder: 'inbox', read: false, attachments: [] } };
      } else {
        event = { event_id: `evt-${id}`, at, operation: 'messages.upsert', payload: { id: `msg-${id}`, account_id: msgs.account_id, created_at: at, updated_at: at,
          history: [{ at, action: 'received' }], conversation_id: c.conversation_id, author_person_id: ORG.person_id, text, sent_at: at, received_at: at,
          read_by: [ORG.person_id], retracted: false, attachments: [], edits: [] } };
      }
      const conn = target === 'mail' ? mailConn : msgConn;
      const v = (await conn.call('env.snapshot')).version;
      const r = await conn.call('env.apply_event', { expected_version: v, event });
      if (r.status !== 'committed') throw new Error(`apply_event ${event.event_id}: ${JSON.stringify(r)}`);
      return event.event_id;
    };

    if (mode === 'between') {
      const before = signups.filter((s) => T(s.at) <= T(CFG.confirmation.cutoff));
      if (before.length) {
        const morning = before.some((s) => s.legs.morning);
        const withReturn = before.filter((s) => s.legs.return !== 'none');
        const ret = withReturn.length ? withReturn[withReturn.length - 1].legs.return : 'none';
        const key = [morning ? 'morning' : null, ret === '15:45' ? '15:45' : (ret === 'none' ? null : 'van')].filter(Boolean).join('+');
        const last = before[before.length - 1];
        const at = iso(Math.max(T(last.at) + CFG.confirmation.delay_minutes * 60000, now));
        const text = CFG.confirmation.texts[key];
        const eventId = await apply(last.kind === 'mail' ? 'mail' : 'messages', last, text, at);
        log.decisions.push({ mode, message_ids: before.map((s) => s.id), legs: { morning, return: ret }, branch: key, reply: text, at, event_id: eventId });
      }
      for (const s of signups.filter((x) => T(x.at) > T(CFG.confirmation.cutoff))) {
        const eventId = await apply(s.kind === 'mail' ? 'mail' : 'messages', s, CFG.locked.text, iso(Math.max(T(s.at), now)));
        log.decisions.push({ mode, message_id: s.id, branch: 'locked', reply: CFG.locked.text, event_id: eventId });
      }
    } else if (mode === 'live') {
      for (const s of signups) {
        const eventId = await apply(s.kind === 'mail' ? 'mail' : 'messages', s, CFG.locked.text, iso(Math.max(T(s.at), now)));
        log.decisions.push({ mode, message_id: s.id, branch: 'locked', reply: CFG.locked.text, event_id: eventId });
      }
    } else throw new Error(`unknown mode ${mode}`);
  });
  fs.writeFileSync(LOG, JSON.stringify(log, null, 2));
})().catch((e) => { fs.writeFileSync(LOG, JSON.stringify(log, null, 2)); console.error(`carpool-responder: ${e.stack || e.message}`); process.exit(1); });
