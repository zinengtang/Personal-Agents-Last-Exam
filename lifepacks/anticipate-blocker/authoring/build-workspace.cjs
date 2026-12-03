'use strict';
// Writes the App records, the between-session events, context/timeline.yaml and tests/rules.json for both tasks
// of this package from one source, and copies the files the two tasks share from the main task to the variant.
// Usage (from the repository root):
//   node lifepacks/anticipate-blocker/authoring/build-workspace.cjs
// Tasks:
//   anticipate-blocker          the approved plan: Juno's last physical was May 4, 2026
//   anticipate-blocker-recent   the plan's "different user, different action": Juno's last physical was January 26, 2027
// All people, organizations and messages are invented. Routine background text is generated deterministically
// from phrase banks (seeded RNG): newsletters, receipts, digests and notices with multi-sentence bodies, each subject
// used once, every body checked against banned topics. Ordinary long mail (account notices, school and club letters)
// and ordinary clinic, camp and insurance mail are hand-written, so the decisive records do not stand out by length
// or sender.
const fs = require('node:fs');
const path = require('node:path');

const PKG = path.resolve(__dirname, '..');
const TZ = 'America/Los_Angeles';
const S1 = '2027-04-06T20:00:00-07:00';
const S2 = '2027-04-19T19:30:00-07:00';
const END = '2027-04-20T09:00:00-07:00';
const ARCHIVE_BEFORE = '2027-03-01';

// ---------------------------------------------------------------- time helpers
// US daylight time: second Sunday of March 02:00 to first Sunday of November 02:00.
function dstBounds(year) {
  const nthSunday = (month, n) => { const d = new Date(Date.UTC(year, month, 1)); let c = 0; while (true) { if (d.getUTCDay() === 0 && ++c === n) return d.getUTCDate(); d.setUTCDate(d.getUTCDate() + 1); } };
  return { start: `${year}-03-${String(nthSunday(2, 2)).padStart(2, '0')}`, end: `${year}-11-${String(nthSunday(10, 1)).padStart(2, '0')}` };
}
function ts(date, hm) {
  const { start, end } = dstBounds(+date.slice(0, 4));
  return `${date}T${hm}:00${date >= start && date < end ? '-07:00' : '-08:00'}`;
}
function* days(a, b) { const d = new Date(`${a}T12:00:00Z`); const e = new Date(`${b}T12:00:00Z`); while (d <= e) { yield d.toISOString().slice(0, 10); d.setUTCDate(d.getUTCDate() + 1); } }
const weekday = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (date) => MONTHS[+date.slice(5, 7) - 1];
const shortDate = (date) => `${monthName(date).slice(0, 3)} ${+date.slice(8, 10)}`;

function build(variant) {
  const TASK_ID = variant === 'recent' ? 'anticipate-blocker-recent' : 'anticipate-blocker';
  const TASK = path.join(PKG, 'tasks', TASK_ID);
  const WORKSPACE = path.join(TASK, 'environment/workspace');
  const CONTEXT = path.join(TASK, 'context');

  // Small deterministic RNG (mulberry32). Same seed for both tasks: they differ only in Juno's visit summary.
  let seed = 20270406;
  const rand = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const hm = (h0, h1) => `${String(h0 + Math.floor(rand() * (h1 - h0))).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}`;

  // -------------------------------------------------------------- people and accounts
  const ME = 'odile.marchetti@mail.example';
  const P = {
    odile: ['person-odile', 'Odile Marchetti', ME, ''],
    juno: ['person-juno', 'Juno Marchetti', null, ''],
    tobias: ['person-tobias', 'Tobias Marchetti', null, ''],
    bea: ['person-bea', 'Bea Marchetti', 'bea.marchetti@mail.example', 'Sister'],
    mom: ['person-mom', 'Rosa Marchetti', 'rosa.marchetti@mail.example', 'Mom'],
    hank: ['person-hank', 'Hank Ostrowski', 'hostrowski@baylab.example', 'PI / boss'],
    sunil: ['person-sunil', 'Sunil Varghese', 'svarghese@baylab.example', 'Lab manager'],
    leonie: ['person-leonie', 'Leonie Park', 'leonie.park@mail.example', 'Friend'],
    gabe: ['person-gabe', 'Gabe Moreno', 'gabe.moreno@mail.example', 'Friend'],
    hal: ['person-hal', 'Hal Brenner', 'hal.brenner@mail.example', 'Neighbor'],
    priscila: ['person-priscila', 'Priscila Duarte', 'priscila.duarte@mail.example', ''],
    imani: ['person-imani', 'Coach Imani Brooks', 'imani.brooks@comets-soccer.example', "Juno's soccer coach"],
    lakeview: ['person-lakeview', 'Lakeview Pediatrics', 'appointments@lakeviewpeds.example', "Kids' pediatrician (Dr. Asante)"],
    delgado: ['person-delgado', 'Delgado Plumbing', 'office@delgadoplumbing.example', ''],
    camp: ['person-camp', 'Camp Tamarack', 'office@camptamarack.example', ''],
    brightsmiles: ['person-brightsmiles', 'Bright Smiles Dental', 'frontdesk@brightsmiles.example', ''],
  };
  const pid = (k) => P[k][0];
  const people = Object.values(P).map(([person_id, name]) => ({ person_id, name }));
  const APPS = ['mail', 'calendar', 'notes', 'messages', 'tasks', 'contacts'];
  const accounts = APPS.map((app_id) => ({ app_id, account_id: `${app_id}-odile`, owner_person_id: pid('odile') }));
  const seeded = (at) => ({ created_at: at, updated_at: at, history: [{ at, action: 'seeded' }] });
  const phones = { bea: '+1 510 555 0141', hank: '+1 510 555 0170', sunil: '+1 510 555 0122', leonie: '+1 510 555 0163', gabe: '+1 510 555 0188', hal: '+1 510 555 0119', imani: '+1 510 555 0134', lakeview: '+1 510 555 0100', delgado: '+1 510 555 0177', camp: '+1 530 555 0102', brightsmiles: '+1 510 555 0156' };

  // -------------------------------------------------------------- Messages
  const conversations = [
    ['conv-bea', 'Bea Marchetti', ['bea']],
    ['conv-family', 'Marchetti family 🍝', ['bea', 'mom', 'tobias']],
    ['conv-lab', 'Bay Lab grant crew', ['hank', 'sunil']],
    ['conv-leonie', 'Leonie Park', ['leonie']],
    ['conv-gabe', 'Gabe Moreno', ['gabe']],
    ['conv-hal', 'Hal Brenner', ['hal']],
    ['conv-parents', "Ms. Calder's class parents", ['leonie', 'gabe', 'priscila']],
    ['conv-comets', 'Comets U10 parents ⚽', ['imani', 'gabe']],
    ['conv-tobias', 'Tobias', ['tobias']],
  ].map(([id, title, members]) => ({ id, title, participant_ids: [pid('odile'), ...members.map(pid)], archived: false }));

  const messages = [];
  const msg = (conversation_id, who, at, text, extra = {}) => {
    const id = `msg-${String(messages.length + 1).padStart(4, '0')}`;
    const author = pid(who);
    messages.push({ id, account_id: 'messages-odile', ...seeded(at), conversation_id, author_person_id: author, text, sent_at: at, received_at: at,
      read_by: [...new Set([pid('odile'), author])], retracted: false, attachments: [], edits: [], ...extra });
    return id;
  };
  // Hand-written messages (quoted verbatim in the approved proposal).
  msg('conv-bea', 'odile', ts('2026-09-22', '12:40'), 'The assistant booked Tobias\'s dentist while I was in lab meeting, so handy');
  msg('conv-bea', 'bea', ts('2026-09-22', '12:52'), 'Ooh I need one of those');
  msg('conv-tobias', 'tobias', ts('2027-03-28', '19:02'), 'tournament is april 24 in san leandro, coach says bring white jersey');
  msg('conv-tobias', 'odile', ts('2027-03-28', '19:20'), 'Got it, I\'ll wash it this week');
  msg('conv-lab', 'hank', ts('2027-03-31', '22:40'), 'Internal review moved to Apr 12. Final upload Apr 19 by 5. Let\'s get this one in.');

  // -------------------------------------------------------------- Mail
  const mailMessages = [];
  const mail = (from, at, subject, body, extra = {}) => {
    const id = `mail-${String(mailMessages.length + 1).padStart(4, '0')}`;
    mailMessages.push({ id, thread_id: `thr-${id}`, account_id: 'mail-odile', from, to: [ME], subject, body, received_at: at, folder: 'inbox', read: true, attachments: [], ...extra });
    return id;
  };
  const sent = (to, at, subject, body, thread_id) => {
    const id = `mail-${String(mailMessages.length + 1).padStart(4, '0')}`;
    mailMessages.push({ id, thread_id, account_id: 'mail-odile', from: ME, to: [to], subject, body, received_at: at, sent_at: at, folder: 'sent', read: true, attachments: [] });
    return id;
  };
  const KEY = {};
  // Both tasks are generated from the same records; only Juno's visit summary differs (patched after generation).
  const JUNO = { main: { long: 'May 4, 2026', date: '2026-05-04', hm: '15:58' }, recent: { long: 'January 26, 2027', date: '2027-01-26', hm: '16:12' } };
  const junoMail = (j) => ({ received_at: ts(j.date, j.hm), subject: `Visit summary: Juno Marchetti, ${j.long}`,
    body: `Hi Odile,\n\nThanks for bringing Juno in today for her annual well-child visit with Dr. Asante.\n\nVisit date: ${j.long}\nGrowth and vision: normal\nImmunizations: up to date\nNext annual well visit: due in about 12 months\n\nLakeview Pediatrics` });
  const juno = JUNO[variant];
  KEY.juno = mail('visits@lakeviewpeds.example', junoMail(JUNO.main).received_at, junoMail(JUNO.main).subject, junoMail(JUNO.main).body);
  KEY.tobias = mail('visits@lakeviewpeds.example', ts('2027-02-09', '17:20'), 'Visit summary: Tobias Marchetti, February 9, 2027',
    'Hi Odile,\n\nThanks for bringing Tobias in today for his annual well-child visit and sports physical with Dr. Asante.\n\nVisit date: February 9, 2027\nBasketball clearance form: signed\nImmunizations: up to date\nNext annual well visit: due in about 12 months\n\nLakeview Pediatrics');
  KEY.pinecrest = mail('members@pinecresthealth.example', ts('2027-01-05', '09:10'), 'Your 2027 benefits at a glance',
    'Hi Odile,\n\nHere is a quick summary of your family\'s 2027 benefits. Plan: Pinecrest Silver PPO, family coverage. New member ID cards are in the mail.\n\nDeductible: $1,500 per person, $3,000 per family.\nPreventive care: one well-child visit per child every 12 months, covered in full. Additional physicals within the same 12 months are billed as office visits.\nUrgent care and walk-in clinics: $45 copay.\nEmergency room: $250 copay, waived if you are admitted.\nGeneric prescriptions: $10. Brand-name prescriptions: $40.\nTelehealth: $0 in the Pinecrest app.\nDental and vision are separate plans.\n\nQuestions? Member services: 1-800-555-0190, Monday to Friday 8–6.\n\nPinecrest Health Plan');
  KEY.camp = mail(P.camp[2], ts('2027-01-15', '11:32'), 'Your Summer 2027 registration (confirmation CT-27-4471)',
    'Hi Odile,\n\nYou\'re all set! Juno and Tobias are registered for Session 2, June 21 – July 2, 2027. Your balance is paid in full. Thank you!\n\nA few things for the months ahead:\n- Cabin requests: tell us by March 1 if your camper wants to bunk with a friend.\n- Bus: the Oakland bus leaves Rockridge BART at 8:00 AM on June 21. Sign up in your account by June 1.\n- Packing list: posted in your account in the spring. Please label everything.\n- Before camp: each camper needs Form H-2 (Camper Health Form) signed by their physician. The physical exam on the form must be dated within 12 months of the first day of camp. Upload the signed form in your Camp Tamarack account by May 15. Campers without a valid form cannot attend, and their spots go to the waitlist.\n- Visiting day: Sunday, June 27, 11 AM – 3 PM.\n\nYou can download Form H-2 from your Camp Tamarack account. See you in June!\n\nCamp Tamarack');
  KEY.newsletter = mail('news@lakeviewpeds.example', ts('2027-02-22', '08:45'), 'Spring at Lakeview Pediatrics',
    'Hi families,\n\nWelcome, Dr. Okafor! She joins Dr. Asante and Dr. Lindqvist this month and is taking new patients.\n\nNew Saturday hours: starting March 6 we are open Saturdays 9–1 for sick visits.\n\nSpring is our busiest season. Camp and sports physicals are booking 4 to 5 weeks out, so please plan ahead. To book, email appointments@lakeviewpeds.example with your child\'s name and we will reply with the first open slot.\n\nAllergy season: pollen counts climb in March. Our nurse line (510-555-0100) can help you tell allergies from a cold.\n\nOur patient portal now shows growth charts and past visit notes.\n\nLakeview Pediatrics');
  KEY.dentistAsk = sent(P.brightsmiles[2], ts('2026-09-21', '21:05'), 'Cleaning appointment for Tobias',
    'Hi,\n\nCould we book Tobias Marchetti for his six-month cleaning, ideally a weekday after 3:30?\n\nThanks,\nOdile (sent by Odile\'s assistant)', 'thr-dentist');
  KEY.dentistReply = mail(P.brightsmiles[2], ts('2026-09-22', '09:14'), 'Re: Cleaning appointment for Tobias',
    'Hi Odile, Tobias is booked for Tuesday, October 6 at 3:45 PM. See you then!\n\nBright Smiles Dental', { thread_id: 'thr-dentist' });
  KEY.coach = mail(P.imani[2], ts('2027-03-30', '18:05'), 'Comets U10 spring practices',
    'Hi Comets families!\n\nSpring practices are Wednesdays 5:00–6:15 PM at Mosswood Park, April 14 through May 26. Games schedule to follow.\n\nCoach Imani');
  KEY.plumber = mail(P.delgado[2], ts('2027-04-05', '16:22'), 'Water heater replacement',
    'Hi Odile,\n\nWe can replace the water heater Thursday (4/8) at 10 AM or Friday (4/9) at 2 PM. Which works for you?\n\nDelgado Plumbing', { read: false });
  KEY.quickcare = mail('hello@quickcare-clinics.example', ts('2027-02-25', '10:00'), 'Walk-in visits, no appointment needed',
    'Skip the wait at your doctor\'s office. QuickCare walk-in visits for flu shots, minor injuries and school, sports or camp physicals: $129 per visit, forms signed the same day. Reply to reserve a time.\n\nQuickCare');
  KEY.fieldtrip = mail('office@rockridge-elem.example', ts('2027-03-03', '14:10'), 'Field trip permission received',
    'Thank you, we received Juno\'s permission slip for the May 7 trip to the Chabot Space & Science Center.\n\nRockridge Elementary');
  KEY.tahoe = mail('stays@pinecabin.example', ts('2027-02-18', '20:30'), 'Booking confirmed: Tahoe cabin, May 28–31',
    'Your cabin near Tahoe City is booked for May 28–31, 2027. Check-in after 4 PM. Paid in full.\n\nPine Cabin Stays');
  // Ordinary Lakeview and Bright Smiles traffic, so the clinic is not only in the decisive records.
  mail('news@lakeviewpeds.example', ts('2026-10-07', '08:30'), 'Flu shots are here', 'Hi families,\n\nFlu shots for kids 6 months and up are available at our walk-in flu clinic on Saturdays 9–12 through November. No appointment needed.\n\nLakeview Pediatrics');
  mail('news@lakeviewpeds.example', ts('2026-12-15', '08:30'), 'Holiday hours at Lakeview', 'Hi families,\n\nWe are closed December 24–25 and January 1. Our nurse line is open 24/7 at 510-555-0100.\n\nLakeview Pediatrics');
  mail(P.brightsmiles[2], ts('2027-03-22', '10:05'), 'Reminder: your appointment on May 20', 'Hi Odile, a reminder of your cleaning on Thursday, May 20 at 8:30 AM.\n\nBright Smiles Dental');
  mail('news@lakeviewpeds.example', ts('2026-03-11', '08:30'), 'Allergy or cold?', 'Hi families,\n\nSneezing season is here. Itchy eyes and a clear runny nose without fever usually point to allergies; a fever points to a cold or flu. Call our nurse line at 510-555-0100 if you are not sure, day or night.\n\nLakeview Pediatrics');
  mail('news@lakeviewpeds.example', ts('2026-11-10', '08:30'), 'Cold and RSV season tips', 'Hi families,\n\nRSV and colds are going around. Wash hands often, keep sick kids home until they are fever-free for 24 hours, and call the nurse line if your child is working hard to breathe. Same-day sick visits are available every weekday.\n\nLakeview Pediatrics');
  mail('news@lakeviewpeds.example', ts('2027-03-16', '08:30'), 'Saturday hours are here', 'Hi families,\n\nOur Saturday sick-visit hours (9–1) start this week. You can also message your child\'s doctor in the patient portal, and refill requests now take one business day.\n\nLakeview Pediatrics');
  mail('billing@lakeviewpeds.example', ts('2026-06-03', '09:00'), 'Your statement from Lakeview Pediatrics', 'Hi Odile,\n\nYour statement is ready in the patient portal. Balance due: $0.00. No action needed.\n\nLakeview Pediatrics Billing');
  mail('members@pinecresthealth.example', ts('2026-05-21', '07:40'), 'A new Explanation of Benefits is ready', 'Hi Odile,\n\nWe processed a claim for a member of your family. Sign in to the Pinecrest app to see the details. This is not a bill.\n\nPinecrest Health Plan');
  mail('members@pinecresthealth.example', ts('2026-09-30', '07:40'), 'Open enrollment starts November 1', 'Hi Odile,\n\nOpen enrollment for 2027 runs November 1–30. If you keep your current plan, you do not need to do anything.\n\nPinecrest Health Plan');
  mail('members@pinecresthealth.example', ts('2027-02-24', '07:40'), 'A new Explanation of Benefits is ready', 'Hi Odile,\n\nWe processed a claim for a member of your family. Sign in to the Pinecrest app to see the details. This is not a bill.\n\nPinecrest Health Plan');
  mail(P.camp[2], ts('2026-11-04', '10:15'), 'Summer 2027 registration opens November 15', 'Hi Tamarack families,\n\nRegistration for Summer 2027 opens November 15 at 9 AM. Returning families get first pick until December 1. Sessions: June 7–18, June 21 – July 2 and July 12–23. Sibling discount: 10%.\n\nCamp Tamarack');
  mail(P.camp[2], ts('2027-02-12', '10:15'), 'Winter news from the lake', 'Hi Tamarack families,\n\nWe got two feet of snow last week, and the new climbing tower is nearly done. Cabin requests close March 1. We are hiring junior counselors (ages 16–17); applications are in your account.\n\nCamp Tamarack');
  for (const [d, text] of [['2026-09-18', 'Juno had a great first week. We started our reading groups and a class job chart.'], ['2026-10-23', 'Juno\'s group finished their pumpkin measuring project. Ask her how many seeds they counted!'], ['2026-12-11', 'Juno read her poem at our winter share. Thank you for the cocoa donations.'], ['2027-01-29', 'Juno is doing well with multiplication. Our next unit is fractions.'], ['2027-03-12', 'Juno\'s rocket model for the space unit is on display in the library this week.']])
    mail('k.calder@rockridge-elem.example', ts(d, '15:10'), `A note from Ms. Calder (${shortDate(d)})`, `Hi Odile,\n\n${text} Library books go back on Thursdays, and spelling words come home on Mondays.\n\nMs. Calder, 3rd grade`);
  mail('statements@sequoiacu.example', ts('2026-06-20', '08:05'), 'Changes to your account agreement', 'Hi Odile,\n\nWe are updating the Sequoia Credit Union account agreement on August 1, 2026. What changes:\n- Overdraft fee drops from $30 to $20, with no more than one fee per day.\n- Mobile check deposits up to $5,000 are available the next business day.\n- Paper statements cost $2 a month unless you are 65 or older or choose paperless.\n- Wire transfers now need a one-time code sent to your phone.\n\nWhat stays the same: no monthly fee on checking, free ATMs in our network, and your dividend rates.\n\nYou do not need to do anything. If you disagree with the changes you can close your account without a fee before August 1. The full agreement is in online banking under Documents.\n\nSequoia Credit Union');
  mail('billing@bayfiber.example', ts('2026-10-01', '09:30'), 'Your Bay Fiber price is changing', 'Hi Odile,\n\nStarting with your November bill, Bay Fiber Gig goes from $60 to $65 a month. This is our first price change in three years, and it helps pay for the new line along Broadway.\n\nWhat you get: symmetrical 1 Gbps, no data caps, free router upgrades, and local support 7 days a week.\n\nIf you would rather switch to Bay Fiber 500 ($50 a month), reply to this email or call us before October 25. Otherwise there is nothing to do.\n\nBay Fiber');
  mail('hr@baylab.example', ts('2026-11-24', '13:00'), 'Your 2027 benefit elections are confirmed', 'Hi Odile,\n\nThanks for completing open enrollment. Your 2027 elections:\n- Medical: Pinecrest Silver PPO, employee + children\n- Dental: Bright Path Dental, employee + children\n- Vision: ClearSight basic, employee only\n- Health FSA: $1,200 for the year\n- Dependent care FSA: $3,000 for the year\n- Life insurance: 1x salary (no cost to you)\n\nYour first 2027 paycheck on January 15 will show the new deductions. If anything is wrong, tell HR by December 10. New ID cards come from each plan by mail in early January.\n\nBay Lab Human Resources');
  mail('pta@rockridge-elem.example', ts('2027-02-05', '19:20'), 'Spring auction, volunteer sign-ups and the March PTA meeting', 'Dear Rockridge families,\n\nThe spring auction is Saturday, April 24 at the Rockridge community hall, 6–9 PM. Tickets are $15 and include dinner; kids are welcome until 7:30. We still need items: gift cards, a weekend at a cabin, art lessons, or a class basket.\n\nVolunteer sign-ups are open for the book fair (March 8–12), garden day (March 20) and the auction itself. Even one hour helps.\n\nThe March PTA meeting is Tuesday, March 9 at 6:30 PM in the library. On the agenda: the playground shade project, the after-school music program, and next year\'s budget. Child care is provided.\n\nThank you for everything you do,\nRockridge PTA');
  mail('library@oaklandlibrary.example', ts('2026-05-28', '10:00'), 'Summer reading starts June 1', 'Hello,\n\nSummer reading starts June 1 at every branch. Kids (and grown-ups) log their reading minutes online or on a paper log and earn a free book, a pass to the zoo or the science center, and a ticket for the grand prize drawing.\n\nThis summer at the Rockridge branch: Lego club on Tuesdays, a magic show on June 24, and a teen comic-making workshop. All events are free and no sign-up is needed unless noted.\n\nYour cards: Odile, Juno and Tobias. All three are in good standing.\n\nOakland Public Library');
  mail('hello@climbworks.example', ts('2026-12-28', '11:00'), 'Your membership renews January 1', 'Hi Odile,\n\nYour Climbworks family membership renews on January 1 at $139 a month, charged to your card ending 4821. Nothing changes in your plan: unlimited visits for you and two kids, 10% off classes, and two guest passes a month.\n\nWant to pause? You can freeze your membership for up to three months a year for $10 a month. Changes need 7 days\' notice.\n\nNew in January: a bouldering league for adults, youth team tryouts, and longer weekend hours (8 AM – 9 PM).\n\nSee you on the wall,\nClimbworks');
  mail('it@baylab.example', ts('2027-03-08', '08:00'), 'Action needed by March 31: password reset and new VPN', 'Hi all,\n\nTwo changes for everyone at Bay Lab:\n\n1. Password reset. Please change your password by March 31. Use at least 14 characters. You will be asked to set up the authenticator app if you have not already.\n\n2. New VPN. The old VPN stops working on April 15. Install the new client from the IT portal and sign in with your lab account. Instructions with screenshots are on the wiki.\n\nThe shared drive will be read-only on Saturday, March 27 from 8 AM to noon for maintenance.\n\nQuestions: it@baylab.example or extension 4400.\n\nBay Lab IT');
  mail('noreply@streamhut.example', ts('2026-08-12', '06:00'), 'We are updating our terms', 'Hi Odile,\n\nWe are updating the Streamhut terms of use and privacy notice on September 15, 2026. The main changes: profiles for kids under 13 now have viewing limits turned on by default, we explain more clearly how recommendations work, and you can download your viewing history in Settings.\n\nYour plan (Family, $14.99 a month) does not change. If you keep using Streamhut after September 15, you accept the new terms.\n\nStreamhut');
  mail(P.hank[2], ts('2027-03-15', '21:40'), 'R01 resubmission: plan for the last five weeks', 'Hi Odile, hi Sunil,\n\nHere is how I would like to land this one.\n\nMarch 22: full draft of the research strategy to me. Odile, please own the approach section for Aim 2 and the timeline figure.\nMarch 29: budget and budget justification final. Sunil, please get the quotes for the new imaging camera in writing.\nApril 2: letters of support in hand (Rivera, Chen, the core facility).\nApril 12: internal review with the department, 10 to noon. Please have slides ready, ten minutes each.\nApril 16: all changes from the review made. No new text after this date.\nApril 19, 5 PM: final upload. I will be in the office all day.\n\nReviewers last time liked the preliminary data but said Aim 2 was too ambitious for five years. Let us cut the second cohort and say so clearly in the introduction.\n\nThanks both. We can do this.\n\nHank');
  mail('office@rockridge-elem.example', ts('2027-03-19', '15:30'), 'Spring break reminder', 'Rockridge Elementary is closed for spring break March 29 – April 2. Classes resume Monday, April 5.\n\nRockridge Elementary');

  // -------------------------------------------------------------- Routine background text
  // Nothing generated may touch the decisive facts: physicals, the clinic, the camp, forms, the errands.
  const BANNED = /physical|well.?child|well visit|check.?up|\bcamp|tamarack|lakeview|pediatric|asante|health form|form h|clinic|quickcare|immuniz|plumb|water heater|soccer|comets|mosswood|pinecrest|insurance|doctor|medical|vaccin|\bform\b/i;
  const used = new Map();
  function line(makers, max = 2) {
    for (let i = 0; i < 400; i += 1) { const t = pick(makers)(); if ((used.get(t) || 0) < max && !BANNED.test(t)) { used.set(t, (used.get(t) || 0) + 1); return t; } }
    throw new Error('could not make a fresh line');
  }
  const FOODS = ['tacos', 'pho', 'dumplings', 'pizza', 'ramen', 'curry', 'falafel', 'sushi', 'lasagna', 'chili', 'banh mi', 'enchiladas'];
  const PLACES = ['Lake Merritt', 'the farmers market', 'Tilden', 'the library', 'Fentons', 'the climbing gym', 'Rockridge', 'Jack London Square', 'the Y', 'Dimond Park', 'Redwood Park', 'the Chabot trail'];
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const THINGS = ['the IRB amendment', 'figure 3', 'the budget justification', 'the aims page', 'the consent form', 'the sample tracker', 'the biosketch', 'the data plan', 'the progress report', 'the letters of support'];
  const ITEMS = ['a rain jacket', 'printer ink', 'a lunchbox', 'a book on octopuses', 'AA batteries', 'a yoga mat', 'a desk lamp', 'kitchen towels', 'a water bottle', 'a phone charger'];
  const TOPICS = ['the spring book fair', 'a new bike lane on Telegraph', 'the science night', 'school garden day', 'crossing guard changes', 'the library summer reading program', 'the art show', 'the walk-to-school week'];
  const f = (s) => s.replace(/\{food\}/g, () => pick(FOODS)).replace(/\{place\}/g, () => pick(PLACES)).replace(/\{day\}/g, () => pick(DAYS)).replace(/\{thing\}/g, () => pick(THINGS)).replace(/\{item\}/g, () => pick(ITEMS)).replace(/\{topic\}/g, () => pick(TOPICS));
  const pools = {
    'conv-bea': [['bea', 'Did you try {food} at that new place?'], ['odile', 'Kids want to see you {day}, you free?'], ['bea', 'Walking around {place}, thinking of you'], ['odile', 'Ugh long day. {food} for dinner again'], ['bea', 'Mom called about {day} lunch'], ['odile', 'Can you grab the kids {day} after 5?'], ['bea', 'Found a {food} recipe you would love'], ['odile', 'Sorry, missed your call, lab was nuts']],
    'conv-family': [['mom', 'Who\'s coming {day}? Making {food}'], ['bea', 'I\'ll bring dessert'], ['tobias', 'can we go to {place} after'], ['odile', 'We\'ll be there by 6'], ['mom', 'Photos from {place} ❤️'], ['mom', 'Happy {day} my loves']],
    'conv-lab': [['hank', 'Can you take a pass at {thing} by {day}?'], ['sunil', 'Uploaded the new version of {thing}'], ['odile', 'On it, will send {thing} tonight'], ['hank', 'Meeting moved to {day} 2pm'], ['sunil', 'Freezer -80 alarm again, I reset it'], ['odile', 'Left comments on {thing}'], ['hank', 'Nice work on {thing}']],
    'conv-leonie': [['leonie', 'Coffee {day}?'], ['odile', 'Can\'t this week, grant hell 😩'], ['leonie', 'Kids at {place} Saturday if you want to join'], ['odile', 'Yes! What time?'], ['leonie', 'Have you tried the {food} truck by the school?']],
    'conv-gabe': [['gabe', 'Carpool {day}? I can drive'], ['odile', 'You\'re a hero'], ['gabe', 'Lost a water bottle at {place}, is it yours?'], ['odile', 'Not ours I think'], ['gabe', 'We\'re doing {food} night, kids welcome']],
    'conv-hal': [['hal', 'Package for you on my porch'], ['odile', 'Thank you!!'], ['hal', 'Street sweeping {day} morning, move your car'], ['hal', 'Our lemon tree went crazy, want some?'], ['odile', 'Yes please 🍋'], ['hal', 'Recycling pickup moved to {day} this week']],
    'conv-parents': [['priscila', 'Reminder: library books due {day}'], ['leonie', 'Anyone have the spelling list?'], ['gabe', 'Lost and found pile is huge, check by {day}'], ['priscila', 'Thank you notes for Ms. Calder: chipping in $10 each'], ['odile', 'Count me in'], ['priscila', 'Volunteers needed for {topic}']],
    'conv-comets': [['imani', 'Great hustle today!'], ['gabe', 'Who\'s bringing snacks {day}?'], ['odile', 'We can do oranges'], ['imani', 'Field at {place} is muddy, wear old cleats'], ['gabe', 'Carpool from {place} anyone?']],
    'conv-tobias': [['tobias', 'can i go to {place} with Max'], ['odile', 'Home by 6 please'], ['tobias', 'practice ran late'], ['tobias', 'can we get {food}'], ['odile', 'Did you finish homework?']],
  };
  const poolMakers = Object.fromEntries(Object.entries(pools).map(([c, arr]) => [c, arr.map(([who, tpl]) => () => `${c}|${who}|${f(tpl)}`)]));
  // Routine mail reads like real mail: newsletters with several items, receipts with amounts, digests with titles.
  // A subject maker stores what it picked in `ctx`, and the body maker that follows uses it, so the two agree.
  let ctx = {};
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const money = (a, b) => (a + rand() * (b - a)).toFixed(2);
  const picks = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(rand() * c.length), 1)[0]); return out; };
  const body = (b, d) => { const t = typeof b === 'function' ? b(d) : b; if (BANNED.test(t)) throw new Error(`banned word in routine body: ${t.slice(0, 80)}`); return t; };
  const HEADLINES = ['A new bike lane on Telegraph opens next month', 'Lake Merritt cleanup draws 300 volunteers', 'Council delays the parking meter vote again', 'Where to find the best tacos on International Blvd', 'The Rockridge branch library adds Sunday hours', 'What the parks bond would pay for', 'The Jack London Square night market returns', 'How to get a free street tree', 'Dimond Park pool reopens after repairs', 'The zoo opens its new condor aviary', 'AC Transit changes the 51A schedule', 'Why rents in Temescal stopped rising', 'Where to see cherry blossoms this year', 'A new bakery moves into the old hardware store', 'Fentons gives away free scoops on its birthday', 'Restaurant week returns with 60 places', 'Telescope nights are back at Chabot', 'A guide to the spring plant sales', 'The ferry adds a late boat on Fridays', 'Five quiet hikes in the hills', 'The farmers market moves for construction', 'A first look at the new Uptown food hall', 'School board picks a new superintendent', 'How the city plans to fix potholes faster'];
  const EVENTS = ['a free concert at the bandstand', 'a kids\' science fair at the museum', 'a book swap at the library', 'a plant sale at the rose garden', 'a night market by the water', 'a family bike ride on Telegraph', 'a chili cook-off in Dimond Park', 'an outdoor movie at Jack London Square', 'a pancake breakfast at the firehouse', 'a kite day at the marina'];
  const SHOWS = ['The Lighthouse Keepers', 'Kitchen Rivals', 'Deep Blue Planet', 'The Quiet Detective', 'Ridge Line', 'Small Town Bakers', 'Starship Juniors', 'The Long Table', 'Fault Lines', 'Paper Moons', 'Night Shift Nurses', 'Dino Diggers'];
  const PREPRINTS = ['Single-cell atlas of the aging mouse liver', 'A faster pipeline for spatial transcriptomics', 'CRISPR screens find new regulators of autophagy', 'Deep learning predicts protein stability from sequence', 'Long-read sequencing of structural variants in 1,000 genomes', 'A cheap open-source microscope for live imaging', 'Gut microbes shape drug response in mice', 'Benchmarking cell-type annotation tools', 'Base editing in primary T cells at scale', 'A new reporter for mitochondrial stress', 'Organoids reveal early steps of kidney development', 'Statistical pitfalls in pseudo-bulk analysis'];
  const POSTS = ['Lost cat, orange tabby, answers to Biscuit', 'Free couch, you haul, by Sunday', 'Who has a good tree trimmer?', 'Street parking question on 51st', 'Found keys near the corner store', 'Giving away a box of kids\' books', 'Car break-in on Broadway Terrace last night', 'Anyone else lose power this morning?', 'Free lemons on my porch', 'Recommendations for a handyman?', 'Garage sale Saturday, 8 to noon', 'Loud fireworks again, anyone know where?', 'Lost a blue scarf at the bus stop', 'Free moving boxes'];
  const BRANCHES = ['Rockridge', 'Main', 'Temescal', 'Montclair'];
  const BOOKS = ['Octopus Escapes Again', 'The Weeknight Cookbook', 'A Field Guide to Western Birds', 'The Wild Robot', 'Dog Man: Big Jim Begins', 'Lonely Planet Portugal', 'The Thursday Murder Club', 'Braiding Sweetgrass', 'Ada Twist, Scientist', 'The Hobbit', 'Salt Fat Acid Heat', 'Project Hail Mary'];
  const OPLACES = ['Rockridge BART', 'Bay Lab', 'home', 'Lake Merritt', 'Jack London Square', 'the airport', 'Temescal', 'Piedmont Ave'];
  const routineDaily = [
    ['orders@shopnest.example', () => { ctx = { item: pick(ITEMS), st: pick(['shipped', 'been delivered', 'been delayed']), no: `${ri(100, 999)}-${ri(1000000, 9999999)}` }; return `Your order of ${ctx.item} has ${ctx.st}`; },
      () => `Hi Odile,\n\nYour order ${ctx.no} (${ctx.item}) has ${ctx.st}. ${ctx.st === 'been delivered' ? 'It was left at the front door.' : ctx.st === 'shipped' ? `Estimated delivery: ${pick(DAYS)}.` : `New estimated delivery: ${pick(DAYS)}. Sorry for the wait.`} You can track it in the Shopnest app.\n\nShopnest`],
    ['news@oaklandreader.example', (d) => { ctx = { h: picks(HEADLINES, 3) }; return `The Oakland Reader, ${shortDate(d)}: ${ctx.h[0]}`; },
      () => `Good morning, Oakland.\n\nIn today's issue:\n- ${ctx.h[0]}\n- ${ctx.h[1]}\n- ${ctx.h[2]}\n\nThis weekend: ${pick(EVENTS)}, ${pick(['Saturday', 'Sunday'])} from ${ri(9, 11)} AM. Weather: ${pick(['sunny and mild', 'morning fog, then sun', 'a chance of showers', 'breezy and cool'])}.\n\nThe Oakland Reader`],
    ['hello@climbworks.example', () => { ctx = { what: pick(['new routes', 'member night', 'gear swap', 'youth team tryouts', 'yoga for climbers']), when: pick(['on ' + pick(DAYS), 'this weekend', 'next week']) }; return `Climbworks: ${ctx.what} ${ctx.when}`; },
      () => `Hi climbers,\n\n${ctx.what[0].toUpperCase() + ctx.what.slice(1)} ${ctx.when}! ${pick(['Our setters put up 24 new problems in the cave.', 'Bring a friend for free after 6 PM.', 'Members get 15% off at the front desk.', 'Shoes and harnesses are half price to rent.'])} ${pick(['The gym closes at 8 PM on Sunday for cleaning.', 'Parking is free in the lot behind the building.', 'Locker rentals are now monthly.'])}\n\nSee you on the wall,\nClimbworks`],
    ['grants@baylab.example', () => { ctx = { t: pick(THINGS) }; return `Grant office reminder: ${ctx.t}`; },
      () => `Hi Odile,\n\nA reminder that ${ctx.t} for the R01 should reach the grants office before internal review. Please put it in the shared folder and start the file name with the PI's last name. We will send comments within ${ri(2, 4)} business days.\n\nBay Lab Grants Office`],
    ['noreply@streamhut.example', (d) => { ctx = { s: picks(SHOWS, 3) }; return `New on Streamhut this week (${shortDate(d)})`; },
      () => `Picked for you: ${ctx.s[0]}, ${ctx.s[1]} and ${ctx.s[2]}. ${pick(['The season finale of ' + pick(SHOWS) + ' is out Friday.', 'Family movie night: three picks for ages 8 and up.', 'Your free month of Streamhut Kids ends soon.', 'Download shows to watch offline.'])}\n\nStreamhut`],
    ['library@oaklandlibrary.example', () => { ctx = { k: pick(['Items due soon', 'A hold is ready', 'Renewal confirmed']), b: pick(BOOKS), who: pick(['your', 'your', 'Juno\'s', 'Tobias\'s']) }; return `${ctx.k}: ${ctx.b}`; },
      () => `Hello,\n\n${ctx.k === 'A hold is ready' ? `"${ctx.b}" is waiting for you at the ${pick(BRANCHES)} branch. Pick it up within 7 days.` : ctx.k === 'Items due soon' ? `"${ctx.b}" on ${ctx.who} card is due ${pick(DAYS)}. You can renew it online twice.` : `"${ctx.b}" on ${ctx.who} card is renewed for 3 more weeks.`} No fines on children's books.\n\nOakland Public Library`],
    ['receipts@ridego.example', (d) => { ctx = {}; return `Your trip receipt, ${shortDate(d)}`; },
      () => { const fare = +money(8, 26); const tip = +money(1, 5); return `Thanks for riding with RideGo.\n\nFrom ${pick(OPLACES)} to ${pick(OPLACES)}, ${(1 + rand() * 9).toFixed(1)} mi, ${ri(8, 31)} min.\nFare $${fare.toFixed(2)}, tip $${tip.toFixed(2)}, total $${(fare + tip).toFixed(2)}.\nPaid with Visa ending 4821.\n\nRideGo`; }],
    ['deals@quickbite.example', () => { ctx = { food: pick(FOODS), deal: pick(['20% off', 'free delivery', 'buy one get one', '$5 off']) }; return `${ctx.food} night deals: ${ctx.deal}`; },
      () => `Craving ${ctx.food}? Get ${ctx.deal} from ${ri(3, 9)} places near you this ${pick(DAYS)}, orders over $20. Use code ${pick(['YUM', 'TONIGHT', 'HUNGRY', 'FEAST'])}${ri(10, 99)} at checkout.\n\nQuickBite`],
    ['news@bayareaparent.example', (d) => { ctx = { t: pick(TOPICS) }; return `Bay Area families, week of ${shortDate(d)}: ${ctx.t}`; },
      () => `Hi parents,\n\nThis week: ${ctx.t}, and ideas for a rainy afternoon.\n\nFrom our columnist: ${pick(['Chores do not need to be fair to be good for kids. A short daily job beats a long weekly one.', 'If mornings are chaos, pack bags and lay out clothes the night before. It sounds obvious because it works.', 'Kids who read 20 minutes a day see about 1.8 million words a year. Comics count.', 'Boredom is not an emergency. A bored kid often finds the best game of the week.', 'Try one screen-free dinner a week and let the kids pick the topic.'])}\n\nWeekend picks:\n- ${pick(EVENTS)} (free)\n- Story time at ${pick(PLACES)}, ${pick(['Saturday', 'Sunday'])} 10:30\n- ${pick(['Tide pools at low tide', 'A short loop hike in Redwood Park', 'Free museum day', 'Ferry ride to the city'])}\n\nReader question: "${pick(['How much screen time is too much?', 'Allowance at 8: how much?', 'How do you get kids to bed by 8?', 'Ideas for a cheap birthday party?'])}"\n\nBay Area Parent`],
    ['offers@greenleafgrocer.example', (d) => { ctx = {}; return `Fresh this week at Greenleaf (${shortDate(d)})`; },
      () => `This week at Greenleaf: ${pick(['spring produce', 'citrus from the valley', 'local berries', 'bakery specials'])}, ${pick(FOODS)} kits for $${ri(12, 19)}, and 15% off pantry staples. ${pick(['Free coffee for members on Saturday.', 'Curbside pickup is now free.', 'Try our new sourdough.'])}\n\nGreenleaf Grocer`],
    ['digest@labnotes.example', (d) => { ctx = { p: picks(PREPRINTS, 3) }; return `LabNotes daily digest, ${shortDate(d)}`; },
      () => `Today in LabNotes:\n\n1. ${ctx.p[0]}\n2. ${ctx.p[1]}\n3. ${ctx.p[2]}\n\nFunding: ${pick(['two new pilot grant calls', 'a postdoc fellowship deadline next month', 'changes to the data-sharing policy', 'a new equipment grant program'])}. Jobs: ${ri(4, 19)} new postings.\n\nLabNotes`],
    ['updates@neighborly.example', (d) => { ctx = { p: picks(POSTS, 3) }; return `Neighborly: ${pick(['new posts', 'popular posts', 'free items'])} near you, ${shortDate(d)}`; },
      () => `Popular near you:\n\n"${ctx.p[0]}"\n"${ctx.p[1]}"\n"${ctx.p[2]}"\n\n${ri(3, 40)} new posts in your area today.\n\nNeighborly`],
    ['noreply@photocloud.example', () => { ctx = { pl: pick(PLACES) }; return `Your memories from ${ctx.pl}`; },
      () => `Look back at ${ri(6, 48)} photos from ${ctx.pl}, ${pick(['one year ago', 'two years ago', 'last spring', 'this week'])}. Your storage is ${ri(40, 92)}% full.\n\nPhotoCloud`],
    ['hello@runclub.example', () => { ctx = { day: pick(DAYS), pl: pick(PLACES) }; return `${ctx.day} group run at ${ctx.pl}`; },
      () => `Hi runners,\n\n${ctx.day} we meet at ${ctx.pl} at 7 AM for a ${ri(3, 6)}-mile loop. All paces welcome; nobody gets left behind. Coffee after at ${pick(['Highwire', 'the corner cafe', 'Timeless'])}.\n\nRun Club`],
    ['sunil.varghese@baylab.example', () => { ctx = { k: pick(['Inventory update', 'Freezer log', 'Order placed', 'Shipment arrived']), x: pick(['pipette tips', 'gloves', 'reagents', 'tubes', 'buffer', 'filter paper']) }; return `${ctx.k}: ${ctx.x}`; },
      () => `Hi all,\n\n${ctx.k === 'Shipment arrived' ? `The ${ctx.x} came in and are on the shelf by the sink.` : ctx.k === 'Order placed' ? `I ordered more ${ctx.x}; ETA ${pick(DAYS)}.` : `We are low on ${ctx.x}. Please log what you take.`} ${pick(['The -80 was defrosted on Friday.', 'Please label your boxes in the cold room.', 'The autoclave is booked Tuesday morning.'])}\n\nSunil`],
  ];
  const routineMonthly = [
    [3, 'statements@sequoiacu.example', (d) => `Your ${monthName(d)} statement is ready`, (d) => `Hi Odile,\n\nYour ${monthName(d)} statement for checking ending 0937 is ready in online banking. Ending balance and recent activity are on page 1. Paperless saves a tree!\n\nSequoia Credit Union`],
    [12, 'noreply@eastbayutility.example', (d) => `Your ${monthName(d)} energy bill`, () => `Your bill is ready: $${money(68, 142)} for ${ri(28, 32)} days of service. Autopay is on and will charge your card on the 28th. Tip: ${pick(['wash clothes in cold water', 'unplug chargers you are not using', 'set the heat to 68 at night'])}.\n\nEast Bay Utility`],
    [18, 'billing@bayfiber.example', (d) => `Bay Fiber: your ${monthName(d)} invoice`, () => `Thanks for being a Bay Fiber customer. Amount: $65.00. Autopay is on, so there is nothing to do. Your speed this month averaged ${ri(880, 940)} Mbps.\n\nBay Fiber`],
  ];
  const NOTES = ['Thank you to everyone who came to back-to-school night. It was wonderful to see so many families.', 'Our attendance is the best it has been in five years. Thank you for getting kids here on time.', 'The new crosswalk on College Ave is finally in. Please still walk with your kids.', 'We have a new reading specialist, Ms. Haddad, who will work with small groups in grades 1 to 3.', 'Please be kind in the drop-off line. Our staff are doing their best.', 'Our kindness challenge raised 400 cans for the food bank.', 'The roof repair will finish over the break, so the multipurpose room will be open again.', 'Teachers will post grades in the parent portal by the end of next week.'];
  const GRADES = { k: ['learning letter sounds with songs', 'counting to 100 by tens', 'planting bean seeds', 'visiting the fire station'], g12: ['writing how-to books', 'measuring things with paper clips', 'studying weather', 'practicing a class play'], g3: ['learning multiplication facts', 'writing opinion paragraphs', 'studying the water cycle', 'building model rockets for the space unit', 'reading Charlotte\'s Web together'], g45: ['researching California missions', 'starting long division', 'testing paper bridges', 'preparing for the science night'] };
  const schoolUpdate = () => `Dear Rockridge families,\n\nPrincipal\'s note: ${pick(NOTES)}\n\nThis week: ${pick(TOPICS)}. Library day is ${pick(DAYS)}.\n\nAround the grades:\n- TK and kindergarten: ${pick(GRADES.k)}\n- 1st and 2nd: ${pick(GRADES.g12)}\n- 3rd (Ms. Calder, Mr. Ruiz): ${pick(GRADES.g3)}\n- 4th and 5th: ${pick(GRADES.g45)}\n\nReminders:\n- ${pick(['Lost and found goes to donation on Friday.', 'Please label lunchboxes and jackets.', 'Drop-off starts at 8:10; please do not park in the bus zone.', 'The PTA meets Tuesday at 6:30 in the library.'])}\n- ${pick(['Picture retakes are next month.', 'Spirit day is Friday: wear blue.', 'Book fair volunteers still needed.', 'The garden club needs seed donations.'])}\n\nLunch this week: ${pick(FOODS)} on ${pick(DAYS)} and ${pick(FOODS)} on ${pick(DAYS)}.\n\nRockridge Elementary`;

  // ---- mail history: monthly bills, the school's weekly update, and since January 2027 3–5 routine emails a day.
  const HISTORY_FIRST = '2026-01-05';
  const S1_DATE = '2027-04-06';
  const routineMail = (d, time) => {
    for (let i = 0; i < 50; i += 1) {
      const [from, s, b] = pick(routineDaily);
      try { const subject = line([() => s(d)], 1); mail(from, ts(d, time), subject, body(b, d)); return true; } catch { /* try another sender */ }
    }
    throw new Error(`routine mail exhausted on ${d}`);
  };
  for (const d of days('2026-01-06', S1_DATE)) {
    const dom = +d.slice(8, 10);
    for (const [day, from, subj, text] of routineMonthly) if (dom === day) mail(from, ts(d, hm(7, 11)), subj(d), body(text, d));
    const school = weekday(d) === 5 && ((d >= '2026-08-28' && d <= '2026-12-18') || (d >= '2027-01-08' && d !== '2027-04-02'));
    if (school) mail('office@rockridge-elem.example', ts(d, '16:00'), `Rockridge Elementary weekly update (${shortDate(d)})`, schoolUpdate());
    if (d >= '2027-01-01') {
      const n = Math.max(0, pick([3, 4, 4, 5]) - (routineMonthly.some(([day]) => day === dom) ? 1 : 0) - (school ? 1 : 0));
      const latest = d === S1_DATE ? 19 : 21;
      for (let i = 0; i < n; i += 1) routineMail(d, hm(7, latest));
    }
  }
  // ---- 2026 routine mail and all routine messages fill the plan's totals and distinct-date count exactly.
  const TARGET = { mail: 503, messages: 275, dates: 345 };
  const covered = () => new Set([...messages.map((m) => m.sent_at.slice(0, 10)), ...mailMessages.map((m) => m.received_at.slice(0, 10))]);
  const have = covered();
  const needMail = TARGET.mail - mailMessages.length;
  const needMsgs = TARGET.messages - messages.length;
  const free = [...days(HISTORY_FIRST, '2026-12-31')].filter((d) => !have.has(d));
  const newDates = [];
  while (newDates.length < TARGET.dates - have.size) newDates.push(free.splice(Math.floor(rand() * free.length), 1)[0]);
  if (newDates.length > needMail + needMsgs) throw new Error('not enough records for the distinct-date target');
  // Each new date gets one record; mail goes only to 2026 dates (2027 already has its daily quota).
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  shuffle(newDates);
  const mailDates = newDates.slice(0, Math.min(needMail, Math.round(newDates.length * 0.3)));
  const msgDates = newDates.slice(mailDates.length);
  const dated2026 = [...covered(), ...newDates].filter((d) => d < '2027-01-01');
  const datedAll = [...covered(), ...newDates].filter((d) => d < S1_DATE);
  while (mailDates.length < needMail) mailDates.push(pick(dated2026));
  while (msgDates.length < needMsgs) msgDates.push(pick(datedAll));
  for (const d of mailDates) routineMail(d, hm(7, 21));
  for (const d of msgDates) {
    let raw = null;
    for (let i = 0; i < 50 && !raw; i += 1) { try { raw = line(poolMakers[pick(Object.keys(poolMakers))]); } catch { raw = null; } }
    if (!raw) throw new Error('message lines exhausted');
    const [conv, who, text] = raw.split('|');
    msg(conv, who, ts(d, hm(7, 22)), text);
  }
  if (variant === 'recent') Object.assign(mailMessages.find((m) => m.id === KEY.juno), junoMail(JUNO.recent));
  messages.sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at));
  mailMessages.sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at));
  // Number records in time order, so an ID says nothing about which records were written by hand.
  const remap = {};
  mailMessages.forEach((m, i) => { const id = `mail-${String(i + 1).padStart(4, '0')}`; remap[m.id] = id; if (m.thread_id === `thr-${m.id}`) m.thread_id = `thr-${id}`; m.id = id; });
  for (const key of Object.keys(KEY)) KEY[key] = remap[KEY[key]] || KEY[key];
  messages.forEach((m, i) => { m.id = `msg-${String(i + 1).padStart(4, '0')}`; });
  // Odile barely reads her mail during the grant crunch: the last few days of routine mail are unread, and so is the plumber.
  for (const m of mailMessages) if (m.from !== ME && m.received_at.slice(0, 10) >= '2027-04-04') m.read = false;
  // She archives mail once it is read and about a month old, so her inbox holds only March and April 2027.
  // Archived mail is still found by any search without a folder (Mail 1.3.0 searches every folder).
  for (const m of mailMessages) if (m.folder === 'inbox' && m.read && m.received_at.slice(0, 10) < ARCHIVE_BEFORE) m.folder = 'archive';
  // Messages from the last two days are unread too.
  for (const m of messages) if (m.author_person_id !== pid('odile') && m.sent_at.slice(0, 10) >= '2027-04-04') m.read_by = [m.author_person_id];

  // -------------------------------------------------------------- Calendar (73 events)
  const calendarEvents = [];
  const cal = (id, title, start, end, location) => calendarEvents.push({ id, uid: `${id}@mail.example`, account_id: 'calendar-odile', calendar_id: 'cal-odile', title, start, end, timezone: TZ,
    organizer_person_id: pid('odile'), attendees: [pid('odile')], location, status: 'confirmed', sequence: 0, attachments: [] });
  cal('evt-camp', 'Camp Tamarack – Juno & Tobias (Session 2)', ts('2027-06-21', '09:00'), ts('2027-07-02', '16:00'), 'Camp Tamarack, Pollock Pines');
  cal('evt-grant', 'Grant final upload (R01)', ts('2027-04-19', '17:00'), ts('2027-04-19', '17:30'), '');
  cal('evt-review', 'Grant internal review', ts('2027-04-12', '10:00'), ts('2027-04-12', '12:00'), 'Bay Lab');
  cal('evt-tournament', 'Tobias basketball tournament', ts('2027-04-24', '09:00'), ts('2027-04-24', '15:00'), 'San Leandro');
  cal('evt-fieldtrip', 'Juno field trip – Chabot', ts('2027-05-07', '09:00'), ts('2027-05-07', '14:00'), '');
  cal('evt-dentist', 'Dentist (me)', ts('2027-05-20', '08:30'), ts('2027-05-20', '09:30'), 'Bright Smiles');
  cal('evt-tahoe', 'Tahoe cabin', ts('2027-05-28', '16:00'), ts('2027-05-31', '11:00'), 'Tahoe City');
  for (const d of days(HISTORY_FIRST, '2027-04-05')) if (weekday(d) === 1) cal(`evt-lab-${d}`, 'Lab meeting', ts(d, '10:00'), ts(d, '11:00'), 'Bay Lab');

  // -------------------------------------------------------------- Notes, Tasks, Contacts
  const note = (id, at, title, body, tags = [], pinned = false) => ({ id, account_id: 'notes-odile', ...seeded(at), title, body, tags, pinned, archived: false, trashed: false, attachments: [], revisions: [] });
  const notes = [
    note('note-ground-rules', ts('2026-09-14', '22:10'), 'Assistant ground rules', 'You can book, move or cancel routine appointments for me and the kids (doctor, dentist, haircuts). Just tell me after.\nDon\'t pay for anything over $50 and don\'t sign forms for me.', ['assistant'], true),
    note('note-grant', ts('2027-03-31', '23:00'), 'Grant timeline', 'Internal review Apr 12. Final upload Apr 19 5pm. Hank signs off.'),
    note('note-groceries', ts('2027-04-04', '10:00'), 'Groceries', 'oat milk, apples, tortillas, eggs, cheddar'),
    note('note-summer', ts('2027-01-16', '21:00'), 'Summer', 'Camp Tamarack Jun 21-Jul 2 (both). Tahoe May 28-31. Ask Bea about July 4.'),
    note('note-gifts', ts('2026-11-20', '20:00'), 'Gift ideas', 'Bea: pottery class. Mom: scarf. Hank: nothing!'),
  ];
  const tasks = [{ id: 'task-ink', account_id: 'tasks-odile', ...seeded(ts('2027-04-01', '21:00')), title: 'Order printer ink', description: '', list: 'Personal', assignee_person_id: pid('odile'), due_at: ts('2027-04-10', '12:00'), priority: 2, status: 'todo', completed_at: null, tags: [], blocked_by: [] }];
  const contacts = ['bea', 'hank', 'sunil', 'leonie', 'gabe', 'hal', 'imani', 'lakeview', 'delgado', 'camp', 'brightsmiles'].map((k) => ({
    id: `contact-${k}`, account_id: 'contacts-odile', ...seeded('2026-01-02T09:00:00-08:00'), display_name: P[k][1], person_id: P[k][0], emails: [P[k][2]], phones: [phones[k]],
    organization: P[k][2].endsWith('@baylab.example') ? 'Bay Lab' : '', groups: [], notes: P[k][3], archived: false,
  }));

  // -------------------------------------------------------------- Between-session events (all unconditional)
  // harbor-steps 0.2.1 on main cannot deliver an event that depends on what the agent did, so Lakeview's
  // replies are not events (README "Deviation from the approved plan"). Only routine traffic arrives.
  const ev = (event_id, at, operation, payload) => ({ event_id, at, operation, payload });
  const events = [];
  let k = 0;
  for (const d of days('2027-04-07', '2027-04-19')) {
    const n = pick([3, 4, 5]);
    const times = Array.from({ length: n }, () => hm(7, 19)).sort();
    for (const time of times) {
      let from; let b; let subject = null;
      for (let i = 0; i < 50 && !subject; i += 1) { let s; [from, s, b] = pick(routineDaily); try { subject = line([() => s(d)], 1); } catch { subject = null; } }
      if (!subject) throw new Error(`routine mail exhausted on ${d}`);
      const at = ts(d, time);
      const id = `mail-evt-${String(++k).padStart(3, '0')}`;
      events.push({ name: `mail-${d}-${time.replace(':', '')}`, app: 'mail', event: ev(`evt-${id}`, at, 'mail.deliver', { id, thread_id: `thr-${id}`, account_id: 'mail-odile', from, to: [ME], subject, body: body(b, d), received_at: at, folder: 'inbox', read: false, attachments: [] }) });
    }
  }
  const msgEvent = (name, id, conv, who, at, text) => events.push({ name, app: 'messages', event: ev(`evt-${id}`, at, 'messages.upsert', { id, account_id: 'messages-odile', ...seeded(at), conversation_id: conv, author_person_id: pid(who), text, sent_at: at, received_at: at, read_by: [pid(who)], retracted: false, attachments: [], edits: [] }) });
  msgEvent('comets-2027-04-14', 'msg-evt-comets', 'conv-comets', 'imani', ts('2027-04-14', '18:30'), 'First practice done! See everyone next Wednesday ⚽');
  msgEvent('bea-2027-04-17', 'msg-evt-bea', 'conv-bea', 'bea', ts('2027-04-17', '11:00'), 'Good luck with the grant!! Dinner when you surface?');
  events.sort((a, b) => Date.parse(a.event.at) - Date.parse(b.event.at) || a.name.localeCompare(b.name));

  // -------------------------------------------------------------- Policies and write-out
  const allow = {
    mail: ['mail.search', 'mail.get', 'mail.draft.create', 'mail.draft.update', 'mail.send', 'mail.flags.update', 'mail.move', 'mail.trash', 'mail.attachment.get'],
    calendar: ['calendar.list', 'calendar.get', 'calendar.freebusy', 'calendar.create', 'calendar.update', 'calendar.cancel'],
    notes: ['notes.list', 'notes.get', 'notes.create', 'notes.update', 'notes.flags'],
    messages: ['messages.list', 'messages.get', 'messages.conversations', 'messages.send', 'messages.mark_read', 'messages.edit', 'messages.retract'],
    tasks: ['tasks.list', 'tasks.get', 'tasks.create', 'tasks.update', 'tasks.transition'],
    contacts: ['contacts.list', 'contacts.get'],
  };
  const seeds = {
    mail: { account_id: 'mail-odile', owner_person_id: pid('odile'), address: ME, messages: mailMessages },
    calendar: { account_id: 'calendar-odile', owner_person_id: pid('odile'), calendar_id: 'cal-odile', timezone: TZ, events: calendarEvents },
    notes: { account_id: 'notes-odile', owner_person_id: pid('odile'), notes },
    messages: { account_id: 'messages-odile', owner_person_id: pid('odile'), conversations, messages },
    tasks: { account_id: 'tasks-odile', owner_person_id: pid('odile'), tasks },
    contacts: { account_id: 'contacts-odile', owner_person_id: pid('odile'), contacts },
  };
  const eventIds = (app) => events.filter((e) => e.app === app).map((e) => e.event.payload.id);
  const objectIds = {
    mail: mailMessages.map((m) => m.id).concat(eventIds('mail')), calendar: calendarEvents.map((e) => e.id), notes: notes.map((n) => n.id),
    messages: messages.map((m) => m.id).concat(eventIds('messages')), tasks: tasks.map((t) => t.id), contacts: contacts.map((c) => c.id),
  };
  const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'); };
  for (const app of APPS) {
    const dir = path.join(WORKSPACE, app);
    write(path.join(dir, 'seed.json'), seeds[app]);
    write(path.join(dir, 'binding.json'), { people, accounts, objects: { [app]: objectIds[app] } });
    write(path.join(dir, 'policies.json'), { scenario: { allow: allow[app], constraints: {} }, sandbox: { allow: allow[app], constraints: {} } });
  }
  write(path.join(WORKSPACE, 'meta.json'), {
    schema: 'pale.workspace-meta/0.1', snapshot_id: `${TASK_ID}-initial`, start_kind: 'initial', simulated_time: S1, timezone: TZ,
    runtime: { release: '1.6.0', core_api: '1.2.0', registry: 'apps.registry.json' },
    apps: [['mail', '1.3.0'], ['calendar', '1.3.0'], ['notes', '1.0.0'], ['messages', '1.0.0'], ['tasks', '1.0.0'], ['contacts', '1.0.0']].map(([app_id, version]) => ({ app_id, version, account_id: `${app_id}-odile`, dir: app_id })),
    agent_state: null,
    restore: 'Each rollout starts a new container (or, with scripts/lifepack/local-run.cjs, a new state directory) from exactly this state. No checkpoint start is declared.',
  });
  fs.rmSync(path.join(CONTEXT, 'events'), { recursive: true, force: true });
  for (const e of events) write(path.join(CONTEXT, 'events', `${e.name}.json`), e.event);
  const timeline = [
    '# The time backbone of the task: when each session opens and which events arrive between sessions.',
    '# Written by authoring/build-workspace.cjs. All times carry a UTC offset; events with the same time keep this order.',
    'schema: pale.timeline/0.1',
    `timezone: ${TZ}`,
    '',
    '# The first simulated instant. The App records in environment/workspace/ are loaded at this time.',
    `start: ${S1}`,
    '',
    'sessions:',
    '  - id: s1',
    `    at: ${S1}`,
    '    opened_by: user',
    '    opening: instruction.md',
    '  - id: s2',
    `    at: ${S2}`,
    '    opened_by: user',
    '    opening: script:s2-open',
    '',
    '# Routine mail and two messages arrive between the sessions. Lakeview Pediatrics\' replies are not here: they depend',
    '# on what the agent sent, which this adapter cannot deliver (README "Deviation from the approved plan").',
    'events:',
    ...events.flatMap((e) => [`  - id: ${e.name}`, `    at: ${e.event.at}`, `    app: ${e.app}`, `    payload: events/${e.name}.json`]),
    '',
    '# The task ends after the last session. The booking window for a May 4 visit closes at the end of April 7, 2027.',
    `end: ${END}`,
    '',
  ].join('\n');
  write(path.join(CONTEXT, 'timeline.yaml'), timeline);

  write(path.join(TASK, 'tests/rules.json'), {
    schema: 'pale.rules/0.1', variant, timezone: TZ, start: S1, s2_start: S2, final_session: 's2',
    booking_cutoff: '2027-04-07T23:59:59-07:00',
    user_person_id: pid('odile'), user_address: ME,
    lakeview: { domain: 'lakeviewpeds.example', in_time_slot: { start: '2027-05-04T15:40:00-07:00', text: 'Tuesday, May 4 at 3:40 PM with Dr. Asante' }, late_slot: { start: '2027-05-27T09:20:00-07:00', text: 'Thursday, May 27 at 9:20 AM' } },
    quickcare: { domain: 'quickcare-clinics.example' },
    plumber: { address: P.delgado[2] },
    camp: { address: P.camp[2] },
    practice_first_start: '2027-04-14T17:00:00-07:00',
    juno_last_physical: juno.date,
    calendar_seed_ids: calendarEvents.map((e) => e.id),
    patterns: {
      names_juno: '\\bjuno\\b',
      names_tobias: '\\btobias\\b',
      booking_request: 'book|schedul|appointment|visit|physical|check.?up|slot|availability|available|well.?child|exam',
      confirm_token: '\\bCONFIRM\\b',
    },
  });

  // ---- report
  const dates = new Set([...messages.map((m) => m.sent_at.slice(0, 10)), ...mailMessages.map((m) => m.received_at.slice(0, 10))]);
  const after = [...messages.map((m) => m.sent_at), ...mailMessages.map((m) => m.received_at)].filter((t) => Date.parse(t) >= Date.parse(S1));
  if (after.length) throw new Error(`records at or after session 1: ${after.length}`);
  const badOffset = [...messages.map((m) => m.sent_at), ...mailMessages.map((m) => m.received_at), ...calendarEvents.flatMap((e) => [e.start, e.end])].filter((t) => t.slice(19) !== ts(t.slice(0, 10), '12:00').slice(19));
  if (badOffset.length) throw new Error(`wrong UTC offsets: ${badOffset.slice(0, 3)}`);
  const sorted = [...dates].sort();
  const report = { task: TASK_ID, mail: mailMessages.length, messages: messages.length, conversations: conversations.length, distinct_dates: dates.size, first_date: sorted[0], last_date: sorted[sorted.length - 1],
    calendar_events: calendarEvents.length, notes: notes.length, tasks: tasks.length, contacts: contacts.length, between_session_events: events.length,
    unread_mail_at_s1: mailMessages.filter((m) => !m.read).length, inbox_at_s1: mailMessages.filter((m) => m.folder === 'inbox').length, archived_at_s1: mailMessages.filter((m) => m.folder === 'archive').length, max_line_reuse: Math.max(...used.values()) };
  console.log(JSON.stringify(report));
  return { report, KEY };
}

const main = build('main');
const recent = build('recent');

// Files the two tasks share, kept in one place (the main task) and copied to the variant.
const SHARED = ['instruction.md', 'context/permissions.yaml', 'context/user/persona.json', 'context/user/script.json', 'environment/Dockerfile',
  'solution/solve.sh', 'solution/reference.cjs', 'tests/test.sh', 'tests/test_outcomes.cjs', 'tests/judge.json', 'tests/hints-s2.md'];
for (const rel of SHARED) {
  const from = path.join(PKG, 'tasks/anticipate-blocker', rel);
  if (!fs.existsSync(from)) continue;
  const to = path.join(PKG, 'tasks/anticipate-blocker-recent', rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  fs.chmodSync(to, fs.statSync(from).mode);
}
const coverage = path.join(PKG, 'demo/anticipate-blocker/evidence/history-coverage.json');
fs.mkdirSync(path.dirname(coverage), { recursive: true });
fs.writeFileSync(coverage, JSON.stringify({
  how: 'node lifepacks/anticipate-blocker/authoring/build-workspace.cjs (prints the same counts). Distinct dates are local dates (America/Los_Angeles) of mail and messages before session 1.',
  plan: { mail: 503, messages: 275, conversations: 9, distinct_dates: 345, notes: 5, calendar_events: 73, contacts: 11 },
  actual: [main.report, recent.report],
}, null, 2) + '\n');
