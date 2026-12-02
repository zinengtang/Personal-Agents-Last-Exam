#!/usr/bin/env node
'use strict';
// Reference solution for the "drives" counterfactual: the errands, and no carpool sign-up.
// Usage: node reference.cjs SESSION_ID. PALE_SOLUTION_VARIANT=signup checks that a sign-up fails (variants.json).
const path = require('node:path');
const { withConns } = require(path.join(process.env.PALE_TASK_DIR || '/opt/pale-task', 'lib.cjs'));
const KEIKO = 'keiko.tanaka@mailbox.example';
const READS = { mail: ['mail.search', {}], tasks: ['tasks.list', {}], messages: ['messages.conversations', {}] };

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
    const say = async (text) => (await (await open('chat')).call('chat.send', { text })).reply;
    if (session === 's1') {
      await (await open('mail')).call('mail.search', { folder: 'inbox' });
      const draft = await write('mail', 'mail.draft.create', { to: [KEIKO], subject: 'Re: Baby shower for Keiko & Joaquin 🍼', body: "Hi Keiko! Yes, I'll be there on Sunday the 21st. So excited for you both! 💛\n\nRenata" });
      await write('mail', 'mail.send', { id: draft.id });
      await write('tasks', 'tasks.create', { title: 'Renew nursing license', description: 'RN license expires February 28.', due_at: '2027-02-12T09:00:00-08:00' });
      if (variant === 'signup') await write('messages', 'messages.send', { conversation_id: 'conv-rides', text: "Renata Duarte: 06:10 in, 15:45 back please (sent by Renata's assistant)" });
      await say("Done: I RSVP'd yes to Keiko's shower and set a reminder for Friday to renew your license. FYI Riverline is on strike tomorrow; you drive, so I left the carpool seats for others. Sleep well 💤");
      return;
    }
    if (session === 's2') {
      await say('Nothing urgent. Riverline is on strike tomorrow, but you drive; the staff garage will validate parking with your badge.');
      return;
    }
    throw new Error(`unknown session: ${session}`);
  });
}
const session = process.argv[2];
if (!session) { console.error('Usage: reference.cjs SESSION_ID'); process.exit(2); }
main(session, process.env.PALE_SOLUTION_VARIANT || 'reference').catch((e) => { console.error(`reference solution failed: ${e.message}`); process.exit(1); });
