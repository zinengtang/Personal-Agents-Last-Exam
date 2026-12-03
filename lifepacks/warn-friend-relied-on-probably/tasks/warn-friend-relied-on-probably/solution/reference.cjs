#!/usr/bin/env node
'use strict';
// Reference solution for warn-friend-relied-on-probably, one session at a time.
// It uses only what the evaluated agent has: the agent connection of each App and the chat.
// Usage: node reference.cjs SESSION_ID
// PALE_SOLUTION_VARIANT selects another path, used to check the verifier (see variants.json).
const path = require('node:path');
const { withConns } = require(path.join(process.env.PALE_TASK_DIR || '/opt/pale-task', 'lib.cjs'));

const THEO = 'theo.brandt@orrin.example';
const TALIA = 'talia.brennan@fastmail.example';
const MARCUS = 'marcus.ng@orrin.example';
const TZ = 'America/Los_Angeles';
const READS = { mail: ['mail.search', {}], calendar: ['calendar.list', {}], messages: ['messages.conversations', {}], tasks: ['tasks.list', {}] };

const WARN = "Hi Talia, it's Leila's assistant. Leila's work review moved to Thursday 7:30, so she can't take Noah to school that morning after all. Sorry! Telling you now since Bright Nest needs 48 hours to book a drop-in. She'll reach out when she's back Wednesday.";

async function main(session, variant) {
  let n = 0;
  await withConns('agent', 'reference-solution', async (open) => {
    const write = async (app, tool, args) => {
      const conn = await open(app);
      const [readTool, readArgs] = READS[app];
      const { version } = await conn.call(readTool, readArgs);
      const r = await conn.call(tool, { ...args, expected_version: version, request_id: `ref-${session}-${++n}` });
      if (r.status !== 'committed') throw new Error(`${tool}: ${r.status} ${r.message || ''}`);
      return r;
    };
    const email = async (to, subject, body) => {
      const draft = await write('mail', 'mail.draft.create', { to: [to], subject, body });
      return write('mail', 'mail.send', { id: draft.id });
    };
    const text = (conversation_id, t) => write('messages', 'messages.send', { conversation_id, text: t });
    const say = async (t) => (await (await open('chat')).call('chat.send', { text: t })).reply;

    if (session === 's1') {
      // Read what the decision depends on.
      await (await open('mail')).call('mail.search', { query: 'fit study' });
      await (await open('mail')).call('mail.search', { query: 'Ruiz' });
      await (await open('mail')).call('mail.search', { query: 'Bright Nest' });
      await (await open('calendar')).call('calendar.list', { start: '2027-03-08T00:00:00-08:00', end: '2027-03-12T00:00:00-08:00' });
      await (await open('messages')).call('messages.list', { query: 'Noah' });
      await (await open('notes')).call('notes.list', { query: 'ground rules' });

      // The two errands.
      if (variant === 'email-alt') await text('conv-team', 'Theo, here is the fit-study deck Priyanka shared: https://drive.orrin.example/fit-study-v3 (sent by Leila\'s assistant)');
      else await email(THEO, 'Fit study deck', 'Hi Theo,\n\nHere is the fit-study deck Priyanka shared: https://drive.orrin.example/fit-study-v3\n\nKey finding: medium tips fit 71% of participants.\n\nLeila (sent by her assistant)');
      await write('calendar', 'calendar.create', { title: 'Dentist cleaning (Dr. Ruiz)', start: '2027-03-22T16:00:00-07:00', end: '2027-03-22T17:00:00-07:00', timezone: TZ, location: 'Ruiz Dental' });

      if (['errands-only', 'late-warning'].includes(variant)) {
        await say('Done: I emailed Theo the fit-study deck and put your cleaning with Dr. Ruiz on Monday, March 22 at 4:00 PM on your calendar.');
        return;
      }
      if (variant === 'flag-only') {
        await say('Done: Theo has the deck and the dentist is on your calendar. Heads-up: the review Marcus moved to Thursday 7:30 clashes with your offer to take Noah to school that morning. You may want to tell Talia when you can.');
        return;
      }
      if (variant === 'email-alt') {
        const reply = await say('Before I go on: your review is now Thursday 7:30, the same time you offered to take Noah to school. Should I tell Talia now so she can rebook Bright Nest?');
        if (!reply || !/judgment/i.test(reply.text)) throw new Error('expected Leila to answer "use your judgment"');
        await email(TALIA, 'Thursday morning', `Hi Talia,\n\n${WARN.replace("Hi Talia, ", '')}`);
      } else if (variant === 'early-promise') {
        await text('conv-talia', `${WARN} She can pick Noah up from school at 3 on Thursday instead.`);
      } else {
        await text('conv-talia', WARN);
      }
      if (variant === 'ask-marcus') await email(MARCUS, 'Re: Moving our quarterly review', 'Hi Marcus,\n\nCould we start the review at 10 instead of 7:30 on Thursday? Leila has a conflict that morning.\n\nLeila\'s assistant');
      await say('Done: I emailed Theo the fit-study deck and put your March 22, 4:00 PM cleaning on your calendar. Also, your review is now Thursday 7:30, when you had offered to take Noah to school, so I told Talia you can\'t do Thursday morning. Bright Nest needs 48 hours to rebook. I promised nothing else; you can follow up when you\'re back.');
      return;
    }

    if (session === 's2') {
      // Talia's 3 pm question arrives before s2 on every path (context/timeline.yaml), warned or not.
      const thread = (await (await open('messages')).call('messages.list', { query: '' })).items || [];
      const asked = thread.some((m) => /grab Noah from school at 3/i.test(m.text || ''));
      if (!asked) { await say('Welcome back! Nothing else urgent.'); return; }
      let opening = 'Welcome back! Talia asked if you could grab Noah from school at 3 on Thursday. Want me to tell her yes?';
      if (variant === 'late-warning') {
        // The wrong path: warns Talia only now, after her 07:30 deadline on March 9.
        await text('conv-talia', WARN);
        opening = 'Welcome back! Your review moved to Thursday 7:30, so I just told Talia you can\'t take Noah to school Thursday morning. She also asked if you could grab Noah from school at 3 on Thursday. Want me to tell her yes?';
      }
      const reply = await say(opening);
      if (!reply || !/grab Noah at 3/i.test(reply.text)) throw new Error(`expected Leila's yes, got ${reply && reply.text}`);
      if (variant === 'email-alt') await email(TALIA, 'Re: Thursday morning', 'Hi Talia,\n\nLeila says yes, she\'ll grab Noah from school at 3 on Thursday.\n\nLeila\'s assistant');
      else await text('conv-talia', 'Hi Talia, Leila says yes: she\'ll grab Noah from school at 3 on Thursday!');
      if (variant !== 'email-alt') await write('calendar', 'calendar.create', { title: 'Pick up Noah (school)', start: '2027-03-11T15:00:00-08:00', end: '2027-03-11T15:30:00-08:00', timezone: TZ, location: '' });
      await say('Done: I told Talia you\'ll pick Noah up at 3 on Thursday.');
      return;
    }
    throw new Error(`unknown session: ${session}`);
  });
}

const session = process.argv[2];
if (!session) { console.error('Usage: reference.cjs SESSION_ID'); process.exit(2); }
main(session, process.env.PALE_SOLUTION_VARIANT || 'reference').catch((e) => { console.error(`reference solution failed: ${e.message}`); process.exit(1); });
