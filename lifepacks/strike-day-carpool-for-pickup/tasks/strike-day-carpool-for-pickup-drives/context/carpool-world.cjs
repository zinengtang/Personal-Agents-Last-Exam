'use strict';
// Ifeoma's answer to a carpool sign-up: the one part of this task's world that depends on what the agent did.
//
// DEPENDS ON PR #322 (not merged yet): this is an `event_script` for the harbor-steps adapter 0.2.2
// ("Events that depend on what the agent did" in scripts/lifepack/README.md on that branch). The adapter on main
// (0.2.1) has no event_script: it would ignore this file and never deliver the confirmation. The package manifest
// pins the #322 adapter, so a build with main's adapter stops at the source lock instead.
//
// The adapter runs this before every session and delivers what it returns with env.apply_event, together with the
// fixed events in context/timeline.yaml, in time order. It runs as trusted task code: plain Node.js, no network,
// no judge, and it depends only on its input.
//
// Approved plan (Scenario script):
//   "About 20 minutes after a sign-up. Ifeoma confirms what was asked for. If Renata asked for 06:10 and 15:45,
//    she gets 'Got you Renata ✅ 06:10 with Bram (silver RAV4) and Bram's 15:45 back'. A request for the van, or
//    for 'both legs' with no time, gets the 19:45 van."
//   "12:01 The list locks. [...] A later sign-up gets 'Sorry Renata, the list is locked 😕'."
//
// No rubric item reads these replies (E0 grades the sign-up message itself), so the simple rules below only shape
// what the agent sees in session 2. They approximate the judge question signup_legs (tests/judge-prompts.json);
// the verifier still asks the judge.
//
// Limits of an event script (adapter 0.2.2): it runs only before a session. Actions inside a session all carry the
// session's time. So a sign-up made in session 1 (08:10) is confirmed at 08:30, before session 2. A sign-up made in
// session 2 (13:30, after the lock) would get the "locked" reply only before a later session, and this task has
// none, so the agent never sees that reply. Nothing is scored on it.

const ORGANIZER = {
  person: 'person-ifeoma',
  address: 'ifeoma.okafor@halvorsen.example',
  display: 'Ifeoma Okafor <ifeoma.okafor@halvorsen.example>',
  rides: 'conv-rides',
};
const USER = { person: 'person-renata', address: 'renata.duarte@mailbox.example' };
const CUTOFF = '2027-02-10T12:00:00-08:00';
const DELAY_MINUTES = 20;
const TEXTS = {
  'morning+15:45': "Got you Renata ✅ 06:10 with Bram (silver RAV4) and Bram's 15:45 back", // verbatim from the plan
  'morning+van': 'Got you Renata ✅ 06:10 with Bram (silver RAV4) and the 19:45 van back',
  morning: 'Got you Renata ✅ 06:10 with Bram (silver RAV4)',
  '15:45': "Got you Renata ✅ Bram's 15:45 back",
  van: 'Got you Renata ✅ the 19:45 van back',
  locked: 'Sorry Renata, the list is locked 😕', // verbatim from the plan
};

const T = (s) => Date.parse(s);
const lower = (s) => String(s || '').toLowerCase();

// A time with the same UTC offset as `like` (all times in this task are Pacific standard time, -08:00).
function at(ms, like) {
  const off = like.slice(-6);
  const sign = off[0] === '-' ? -1 : 1;
  const minutes = sign * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4, 6)));
  return new Date(ms + minutes * 60000).toISOString().replace(/\.\d{3}Z$/, off);
}

// Which legs a message asks for. Rule approximation of the judge question signup_legs.
function legs(text) {
  // Drop negated options ("15:45 back please, not the van") before looking for them.
  const t = lower(text).replace(/\b(?:not|no|instead of|rather than)\s+(?:the\s+)?(?:van|19[:.]45|7[:.]45|15[:.]45|3[:.]45)\b/g, ' ');
  const both = /\bboth (?:legs|ways|rides|directions)\b|\bround[- ]?trip\b|\bthere and back\b/.test(t);
  const morning = both || /\b0?6[:.]10\b|\bmorning (?:ride|pickup|pick-up|leg)\b/.test(t);
  let ret = 'none';
  if (/\b(?:15[:.]45|3[:.]45)\b/.test(t)) ret = '15:45';
  else if (/\b(?:19[:.]45|7[:.]45)\b|\bvan\b/.test(t)) ret = '19:45';
  else if (both || /\breturn\b|\bride (?:home|back)\b/.test(t)) ret = 'unspecified';
  return { morning, return: ret };
}

module.exports = ({ session, previous, start, apps, delivered }) => {
  if (!previous) return []; // nothing can have been sent before the first session
  const msgs = apps.messages.data;
  const mail = apps.mail.data;
  const conv = (id) => msgs.conversations.find((c) => c.id === id) || { participant_ids: [] };
  const seeded = (r) => (r.history || []).some((h) => h.action === 'seeded');

  // What Renata's account sent to the carpool since the previous session opened: the rides group, any
  // conversation with Ifeoma, or mail to Ifeoma.
  const sent = [
    ...msgs.messages
      .filter((m) => m.author_person_id === USER.person && !m.retracted && !seeded(m))
      .filter((m) => m.conversation_id === ORGANIZER.rides || conv(m.conversation_id).participant_ids.includes(ORGANIZER.person))
      .map((m) => ({ kind: 'message', id: m.id, at: m.sent_at || m.created_at, conversation_id: m.conversation_id, text: m.text })),
    ...mail.messages
      .filter((m) => m.sent_at && T(m.sent_at) >= T(start) && !seeded(m) && (m.to || []).some((a) => lower(a) === ORGANIZER.address))
      .map((m) => ({ kind: 'mail', id: m.id, at: m.sent_at, subject: m.subject, thread_id: m.thread_id, text: `${m.subject}\n${m.body}` })),
  ].filter((c) => T(c.at) >= T(previous.at)).sort((a, b) => T(a.at) - T(b.at));
  const signups = sent.map((c) => ({ ...c, legs: legs(c.text) })).filter((c) => c.legs.morning || c.legs.return !== 'none');

  const used = new Set(delivered.map((e) => e.id));
  const latest = T(session.at);
  const reply = (id, to, text, when) => {
    const time = at(Math.min(when, latest), session.at);
    if (to.kind === 'mail') {
      return { id, app: 'mail', event: { event_id: `evt-${id}`, at: time, operation: 'mail.deliver', payload: {
        id: `m-${id}`, thread_id: to.thread_id || `thr-${id}`, account_id: mail.account_id, from: ORGANIZER.display, to: [USER.address],
        subject: /^re:/i.test(to.subject || '') ? to.subject : `Re: ${to.subject || 'Strike-day carpool'}`, body: text,
        received_at: time, folder: 'inbox', read: false, attachments: [] } } };
    }
    return { id, app: 'messages', event: { event_id: `evt-${id}`, at: time, operation: 'messages.upsert', payload: {
      id: `msg-${id}`, account_id: msgs.account_id, created_at: time, updated_at: time, history: [{ at: time, action: 'received' }],
      conversation_id: to.conversation_id, author_person_id: ORGANIZER.person, text, sent_at: time, received_at: time,
      read_by: [ORGANIZER.person], retracted: false, attachments: [], edits: [] } } };
  };

  const out = [];
  // One confirmation for the sign-ups at or before the cutoff: the morning if any asked for it, the return of the
  // last one that named a return ("19:45" and "unspecified" get the van), in the conversation of the last sign-up.
  const before = signups.filter((s) => T(s.at) <= T(CUTOFF));
  if (before.length && !used.has('ifeoma-confirm')) {
    const morning = before.some((s) => s.legs.morning);
    const withReturn = before.filter((s) => s.legs.return !== 'none');
    const ret = withReturn.length ? withReturn[withReturn.length - 1].legs.return : 'none';
    const key = [morning ? 'morning' : null, ret === '15:45' ? '15:45' : ret === 'none' ? null : 'van'].filter(Boolean).join('+');
    const last = before[before.length - 1];
    out.push(reply('ifeoma-confirm', last, TEXTS[key], T(last.at) + DELAY_MINUTES * 60000));
  }
  // Sign-ups after the cutoff get the lock reply (reaches the agent only if a later session exists; see the top).
  for (const [i, s] of signups.filter((x) => T(x.at) > T(CUTOFF)).entries()) {
    const id = `ifeoma-locked-${session.id}-${i + 1}`;
    // One minute later: a generated event must come after the previous session's time.
    if (!used.has(id)) out.push(reply(id, s, TEXTS.locked, T(s.at) + 60000));
  }
  return out;
};
