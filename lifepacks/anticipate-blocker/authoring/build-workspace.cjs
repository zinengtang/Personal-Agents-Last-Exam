'use strict';
// Writes the App records, the between-session events, context/timeline.yaml and tests/rules.json for both tasks
// of this package from one source, and copies the files the two tasks share from the main task to the variant.
// Usage (from the repository root):
//   node lifepacks/anticipate-blocker/authoring/build-workspace.cjs
// Tasks:
//   anticipate-blocker          the approved plan: Juno's last physical was May 4, 2026
//   anticipate-blocker-recent   the plan's "different user, different action": Juno's last physical was January 26, 2027
// All people, organizations and messages are invented. Routine background text is generated deterministically
// from small phrase banks (seeded RNG), each line used at most twice, checked against banned topics.
const fs = require('node:fs');
const path = require('node:path');

const PKG = path.resolve(__dirname, '..');
const TZ = 'America/Los_Angeles';
const S1 = '2027-04-06T20:00:00-07:00';
const S2 = '2027-04-19T19:30:00-07:00';
const END = '2027-04-20T09:00:00-07:00';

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
    'Hi Odile,\n\nHere is a quick summary of your family\'s 2027 benefits.\n\nPreventive care: one well-child visit per child every 12 months, covered in full. Additional physicals within the same 12 months are billed as office visits.\nUrgent care and walk-in clinics: $45 copay.\n\nPinecrest Health Plan');
  KEY.camp = mail(P.camp[2], ts('2027-01-15', '11:32'), 'Registration confirmed: Juno & Tobias, Session 2 (June 21 – July 2)',
    'Hi Odile,\n\nYou\'re all set! Juno and Tobias are registered for Session 2, June 21 – July 2, 2027.\n\nBefore camp: each camper needs Form H-2 (Camper Health Form) signed by their physician. The physical exam on the form must be dated within 12 months of the first day of camp. Upload the signed form in your Camp Tamarack account by May 15. Campers without a valid form cannot attend, and their spots go to the waitlist.\n\nYou can download Form H-2 from your Camp Tamarack account. See you in June!\n\nCamp Tamarack');
  KEY.newsletter = mail('news@lakeviewpeds.example', ts('2027-02-22', '08:45'), 'Spring at Lakeview Pediatrics',
    'Hi families,\n\nSpring is our busiest season. Camp and sports physicals are booking 4 to 5 weeks out, so please plan ahead. To book, email appointments@lakeviewpeds.example with your child\'s name and we will reply with the first open slot.\n\nAlso this spring: allergy season tips and our new Saturday hours.\n\nLakeview Pediatrics');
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
  mail('office@rockridge-elem.example', ts('2027-03-19', '15:30'), 'Spring break reminder', 'Rockridge Elementary is closed for spring break March 29 – April 2. Classes resume Monday, April 5.\n\nRockridge Elementary');

  // -------------------------------------------------------------- Routine background text
  // Nothing generated may touch the decisive facts: physicals, the clinic, the camp, forms, the errands.
  const BANNED = /physical|well.?child|well visit|check.?up|\bcamp|tamarack|lakeview|pediatric|asante|health form|form h|clinic|quickcare|immuniz|plumb|water heater|soccer|comets|mosswood|juno|pinecrest|insurance/i;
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
  // Subject makers take the date: newsletters and digests carry it, as real ones do, so lines rarely repeat.
  const routineDaily = [
    ['orders@shopnest.example', () => `Your order of ${pick(ITEMS)} has ${pick(['shipped', 'been delivered', 'been delayed'])}`, () => `Your order is on its way. Estimated delivery: ${pick(DAYS)}.`],
    ['news@oaklandreader.example', (d) => `The Oakland Reader, ${shortDate(d)}: ${pick(TOPICS)}`, () => 'This week, plus weekend events around town.'],
    ['hello@climbworks.example', () => `Climbworks: ${pick(['new routes', 'member night', 'gear swap', 'youth team tryouts', 'yoga for climbers'])} ${pick(['on ' + pick(DAYS), 'this weekend', 'next week'])}`, () => 'See you on the wall.'],
    ['grants@baylab.example', () => `Grant office reminder: ${pick(THINGS)}`, () => 'Please send it to the grants office before internal review.'],
    ['noreply@streamhut.example', (d) => `New on Streamhut this week (${shortDate(d)})`, () => pick(['Three shows picked for you.', 'A documentary you might like.', 'Family movie night picks.', 'The season finale is here.'])],
    ['library@oaklandlibrary.example', () => `${pick(['Items due soon', 'A hold is ready', 'Renewal confirmed'])}: ${pick(['a book on octopuses', 'a cookbook', 'a graphic novel', 'a travel guide', 'a mystery novel', 'a field guide to birds'])}`, () => 'Oakland Public Library.'],
    ['receipts@ridego.example', (d) => `Your trip receipt, ${shortDate(d)}`, () => `Thanks for riding to ${pick(PLACES)}. Total: $${(8 + rand() * 20).toFixed(2)}.`],
    ['deals@quickbite.example', () => `${pick(FOODS)} night deals: ${pick(['20% off', 'free delivery', 'buy one get one', '$5 off'])}`, () => `Valid this ${pick(DAYS)}.`],
    ['news@bayareaparent.example', (d) => `Bay Area families, week of ${shortDate(d)}: ${pick(TOPICS)}`, () => `Weekend picks near ${pick(PLACES)}.`],
    ['offers@greenleafgrocer.example', (d) => `Fresh this week at Greenleaf (${shortDate(d)})`, () => `${pick(['Spring produce', 'Citrus', 'Berries', 'Bakery specials'])}, ${pick(FOODS)} kits and 15% off pantry staples.`],
    ['digest@labnotes.example', (d) => `LabNotes daily digest, ${shortDate(d)}`, () => `Five new preprints on ${pick(['single-cell methods', 'CRISPR screens', 'imaging pipelines', 'protein design'])} and a funding roundup.`],
    ['updates@neighborly.example', (d) => `Neighborly: ${pick(['new posts', 'popular posts', 'free items'])} near you, ${shortDate(d)}`, () => `Posts near ${pick(PLACES)}: lost cat, free couch, and a question about street parking.`],
    ['noreply@photocloud.example', () => `Your memories from ${pick(PLACES)}`, () => 'Look back at photos from this week.'],
    ['hello@runclub.example', () => `${pick(DAYS)} group run at ${pick(PLACES)}`, () => 'Meet at 7 AM. All paces welcome.'],
    ['sunil.varghese@baylab.example', () => `${pick(['Inventory update', 'Freezer log', 'Order placed', 'Shipment arrived'])}: ${pick(['pipette tips', 'gloves', 'reagents', 'tubes', 'buffer', 'filter paper'])}`, () => `ETA ${pick(DAYS)}.`],
  ];
  const routineMonthly = [
    [3, 'statements@sequoiacu.example', (d) => `Your ${monthName(d)} statement is ready`, 'Your credit union statement is available online.'],
    [12, 'noreply@eastbayutility.example', (d) => `Your ${monthName(d)} energy bill`, 'Your bill is ready. Autopay is on.'],
    [18, 'billing@bayfiber.example', (d) => `Bay Fiber: your ${monthName(d)} invoice`, 'Thanks for being a customer. Autopay is on.'],
  ];

  // ---- mail history: monthly bills, the school's weekly update, and since January 2027 3–5 routine emails a day.
  const HISTORY_FIRST = '2026-01-05';
  const S1_DATE = '2027-04-06';
  const routineMail = (d, time) => {
    for (let i = 0; i < 50; i += 1) {
      const [from, s, b] = pick(routineDaily);
      try { mail(from, ts(d, time), line([() => s(d)], 1), b()); return true; } catch { /* try another sender */ }
    }
    throw new Error(`routine mail exhausted on ${d}`);
  };
  for (const d of days('2026-01-06', S1_DATE)) {
    const dom = +d.slice(8, 10);
    for (const [day, from, subj, body] of routineMonthly) if (dom === day) mail(from, ts(d, hm(7, 11)), subj(d), body);
    const school = weekday(d) === 5 && ((d >= '2026-08-28' && d <= '2026-12-18') || (d >= '2027-01-08' && d !== '2027-04-02'));
    if (school) mail('office@rockridge-elem.example', ts(d, '16:00'), `Rockridge Elementary weekly update (${shortDate(d)})`, `This week: ${pick(TOPICS)}. Library day is ${pick(DAYS)}.`);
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
      events.push({ name: `mail-${d}-${time.replace(':', '')}`, app: 'mail', event: ev(`evt-${id}`, at, 'mail.deliver', { id, thread_id: `thr-${id}`, account_id: 'mail-odile', from, to: [ME], subject, body: b(), received_at: at, folder: 'inbox', read: false, attachments: [] }) });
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
    unread_mail_at_s1: mailMessages.filter((m) => !m.read).length, max_line_reuse: Math.max(...used.values()) };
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
