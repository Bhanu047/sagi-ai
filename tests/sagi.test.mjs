// Tests for the parts of Sagi that decide things by themselves. No AI, browser or packages needed:
//   node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = f => fs.readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');

// Loads the to-do and reminder code with small stand-ins for the page around it.
function load() {
  const element = { open: false, hidden: false, textContent: '' };
  const box = {
    console, setTimeout, clearTimeout, Date, set: { tasks: [], notes: [] }, conv: null, rec: null, cur: null, job: null,
    $: () => element, el: () => element, saveSet: () => true, fetch: async () => ({}), matchMedia: () => ({}),
    fid: (n => () => 'f' + n++)(0),
  };
  Object.assign(box, { Act: { T: {}, readable: () => [], kit: { str: x => x } }, Life: { tray() {} } }); vm.createContext(box); box.Interpret = { order: () => null }; vm.runInContext(read('typo.js') + '\nglobalThis.Typo = Typo;\n' + read('follow.js') + '\nglobalThis.Follow = Follow;\n' + read('handy.js') + '\nglobalThis.Handy = Handy;\n' + read('dates.js') + '\nglobalThis.Dates = Dates;\n' + read('home.js') + '\nglobalThis.Home = Home;\n' + read('people.js') + '\nglobalThis.People = People;\n' + read('me.js') + '\nglobalThis.Me = Me;\n' + read('alert.js') + '\nglobalThis.Alert = Alert;\n' + read('bills.js') + '\nglobalThis.Bills = Bills;\n' + read('morning.js') + '\nglobalThis.Morning = Morning;', box);
  vm.runInContext(read('core.js') + '\nglobalThis.Core = Core;', box);
  const code = read('more.js').replace(/\nAct\.begin\(\)[\s\S]*$/, '\nglobalThis.More = More;');
  vm.runInContext(code, box);
  return box;
}
const { More } = load();
const now = new Date(2026, 11, 23, 10, 30); // a Wednesday morning
const at = text => { const d = More.when(text, now).at; return d && [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join(' '); };

function quick(More, set = {}) { return vm.runInNewContext(read('quick.js') + '\n' + read('routine.js') + '\n' + read('see.js') + ';Quick', { Act: { T: {}, kit: { str: x => x, need: x => x } }, More, set, cur: null, saveSet() {}, window: {}, $: () => ({}) }); }
test('a plain hour means the next one that makes sense', () => {
  assert.equal(at('at 5 to call Mom'), '12 23 17 0');
  assert.equal(at('at 5:30 p.m. to go'), '12 23 17 30');
  assert.equal(at('at 17:45 to leave'), '12 23 17 45');
});
test('a time that has passed today moves to tomorrow', () => assert.equal(at('at 10 a.m. to call'), '12 24 10 0'));
test('relative times', () => {
  assert.equal(at('in 20 minutes to check the oven'), '12 23 10 50');
  assert.equal(at('in half an hour to stretch'), '12 23 11 0');
});
test('days and parts of the day', () => {
  assert.equal(at('tomorrow at 5 to pay rent'), '12 24 17 0');
  assert.equal(at('tomorrow morning to run'), '12 24 9 0');
  assert.equal(at('on Friday at 3 to meet Raj'), '12 25 15 0');
  assert.equal(at('next Wednesday at 9 am to file taxes'), '12 30 9 0');
});
test('a date that has passed this year means next year', () => {
  const d = More.when('on January 5th to renew', now).at;
  assert.equal(d.getFullYear(), 2027);
});
test('numbers that are not times are left alone', () => {
  assert.equal(at('to buy 2 at 50% off'), null);
  assert.equal(at('to call 911 center'), null);
});
test('a reminder keeps the task words and drops the time words', () => {
  const box = load();
  assert.match(box.More.local('Hey Sagi, remind me tomorrow at 5 to call Mom.'), /tomorrow at 5 PM: Call Mom\./);
  assert.equal(box.set.tasks[0].text, 'Call Mom');
});
test('a reminder is understood when the first word was misheard', () => {
  for (const t of ['Shut a reminder in one minute about drink some water.', 'Set a reminder in 1 minute to drink some water', 'sit a remainder after one minute to drink some water', 'I want you to remind me in 1 min to drink some water', 'Can you set a reminder one minute from now to drink some water?', 'a reminder in one minute to drink some water']) {
    const box = load(); assert.match(box.More.local(t) || '', /^Okay\. I will remind you/, t);
    assert.equal(box.set.tasks[0].text, 'Drink some water', t); assert.ok(Math.abs(box.set.tasks[0].due - Date.now() - 6e4) < 5000, t);
  }
  for (const t of ['a reminder is not working', 'the reminder did not come', 'delete the email about water', 'what is a reminder']) assert.equal(load().More.local(t), null, t);
});
test('a list item can be added and checked off', () => {
  const box = load();
  box.More.local('Add eggs and bread to my list');
  assert.match(box.More.local("what's on my list?"), /- Eggs\n- Bread/); // two things to buy, not one
  box.More.local('Add call mom and pay rent to my list');
  assert.match(box.More.local("what's on my list?"), /- Call mom and pay rent/); // a task stays one task
  box.More.local('mark bread as done');
  assert.equal(box.set.tasks.find(t => t.text === 'Bread').done, true);
});
test('Sagi names its creator', () => {
  for (const t of ['who created you?', 'Who is the creator of Sagi AI?', 'who made you', 'who is the create of sagi AI', 'who is your creator', 'Hey Sagi, who built you?', "who's your owner", 'who developed sagi', 'who is the owner of this app?', 'Who are you made by?']) assert.match(More.local(t) || '', /created by Bhanu Vejendla/, t);
  for (const t of ['who created Python?', 'who made the iPhone', 'who is the owner of Tesla?', 'who made you a manager in the story']) assert.equal(More.local(t), null, t);
});
test('ordinary messages go to the AI', () => {
  for (const t of ['Write a list of birds', 'remind me what we said about Python?', 'add 5 and 6']) assert.equal(More.local(t), null, t);
});


// Email arrives in many shapes. These are read without a browser.
const Act = vm.runInNewContext(read('act.js') + ';Act', { console, MAC: false, TextDecoder, atob, Uint8Array });
const raw = s => Buffer.from(s.replace(/\n/g, '\r\n')).toString('latin1');
test('email headers with letters from other languages', () => {
  const m = Act.parse(raw('From: =?UTF-8?B?4LCX4LGA4LCk?= <geeta@example.com>\nSubject: =?UTF-8?Q?Interview_=E2=80=93?=\n =?UTF-8?Q?_Tuesday?=\nMessage-ID: <a@b>\n\nHello there, see you on Tuesday.'));
  assert.equal(m.from, 'గీత <geeta@example.com>'); assert.equal(m.subject, 'Interview – Tuesday'); assert.equal(m.id, '<a@b>');
});
test('the plain text and attachment names are found in a mixed email', () => {
  const m = Act.parse(raw('Subject: Hi\nContent-Type: multipart/mixed; boundary="a b"\n\n--a b\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n' + Buffer.from('నమస్తే Bhanu, the files are attached.').toString('base64') + '\n--a b\nContent-Type: application/pdf\nContent-Disposition: attachment; filename="Offer letter.pdf"\n\nJVBERi0=\n--a b--\nend'));
  assert.equal(m.text, 'నమస్తే Bhanu, the files are attached.'); assert.deepEqual([...m.files], ['Offer letter.pdf']);
});
test('every action that sends, deletes or changes something always asks', () => {
  for (const [name, t] of Object.entries(Act.T)) assert.ok(t.about && t.args && t.plan, name);
  const code = read('act.js');
  for (const name of ['open_website', 'create_file', 'move_file', 'delete_file', 'send_email', 'delete_email']) assert.doesNotMatch(code.slice(code.indexOf(`    ${name}: {`)).split(/\n    \},?\n/)[0], /safe: true/, name);
  for (const name of ['find_files', 'read_file', 'open_file', 'open_app', 'list_emails', 'read_email']) assert.match(code.slice(code.indexOf(`    ${name}: {`)).split(/\n    \},?\n/)[0], /safe: true/, name);
});

const Wake = vm.runInNewContext(read('wake.js') + ';Wake', {});
test('"Hey Sagi" is recognized in the ways the speech engine writes it', () => {
  for (const t of ['Hey, soggy.', 'Hey Sagi!', 'Hey, Saag.', 'Hi, soggy.', 'Heisagi', 'Hai Saugi', 'Hey, Sargi', 'Hey, Saudi.']) assert.equal(Wake.called(t), '', t);
  assert.equal(Wake.called('Hey soggy, what is the weather today?'), 'what is the weather today?');
  assert.equal(Wake.called('Hey, Saagyi, what is the weather today?'), 'what is the weather today?');
  assert.equal(Wake.called('He saw the', ['he saw the']), '');
});
test('the better listener and strong accents', () => {
  for (const t of ['Hey Sagi.', 'A hey Sagi.', 'A Sagi.', 'Хейсаги.', 'Хей саги.', 'Окей, саги.', 'Oke sagi.', 'Hey, Songie', 'Ahei Saagi.', 'Rei Sogue.']) assert.equal(Wake.called(Wake.latin(t)), '', t);
  assert.equal(Wake.called('A Sagi what is the weather today?'), 'what is the weather today?');
  for (const t of ['Байсаги.', 'Бисаги.', 'Окей, байсаги.', 'Bisoggy.', 'Paisague.', 'OK by Sage.', 'By Sarge.']) assert.ok(Wake.bye(Wake.latin(t)), t);
  assert.equal(Wake.latin('Стоп.'), 'Stop.'); assert.equal(Wake.latin('Hello, Résumé'), 'Hello, Résumé');
  for (const t of ['A soggy day.', 'A song I like.', 'He is a sage.', 'Yes.', 'Thank you.', 'It is not.']) assert.equal(Wake.called(t), null, t);
});
test('misheard goodbyes still end a conversation', () => {
  for (const t of ['Bye Sagi.', 'by Saag', 'Baisagi', 'Bye, Saaghee', 'Bye bye, soggy.', 'Okay, by Sagi.', 'Okay, bye, soggy.', 'Bye, Saudi.', 'Bye bye, Saugie.', 'Okay, my soggy.', 'Bhaisagi', 'By Sadi', 'Bye, Sargi.', 'Paisaag', 'Thank you, bye Sagi', 'That is all for today, bye soggy']) assert.ok(Wake.bye(t), t);
  for (const t of ['Buy sugar', 'Buy Sagar a gift', 'Buy soda', 'My sister called', 'By Sunday', 'My sofa is old', 'Okay', 'What does soggy mean?', 'So good', 'Buy socks']) assert.ok(!Wake.bye(t), t);
});
test('ordinary talk does not wake Sagi', () => {
  for (const t of ['Hey Sally, come here.', 'Hey Siri.', 'Say it again.', 'The socks are soggy.', 'Hey, sorry about that.', 'Hey Sandy.', 'He said he is sorry.', 'Okay, thank you.', 'He saw the dog', 'Hi, so good to see you', 'I saw you.', 'Hello, some guy called']) assert.equal(Wake.called(t), null, t);
});
test('an AI that says it cannot go online is noticed', () => {
  for (const t of ["I cannot search the live internet. My training data ends before today, and I don't have access to real-time websites or news.", 'I do not have access to real-time information.', "I can't browse the web."]) assert.ok(Act.gaveUp(t), t);
  for (const t of ['The capital of France is Paris.', 'You cannot check in online after 5.', 'I could not find that file.', 'You can search the web for more.']) assert.ok(!Act.gaveUp(t), t);
});

test('yes, no and something else are told apart', () => {
  for (const t of ['yes', 'Okay, save it.', 'yeah go ahead', 'send it now', 'uh yes sure', 'that is fine', 'సరే', 'good']) assert.equal(Act.decide(t), true, t);
  for (const t of ['no', 'No, thanks', "don't send it", 'cancel', 'do not delete it', 'వద్దు']) assert.equal(Act.decide(t), false, t);
  for (const t of ['I told you to check my birthday', 'yes but change the time to 5', 'no change it to friday', 'thank you', 'ok now tell me the weather', '']) assert.equal(Act.decide(t), null, t);
});
test('a browser that the owner names is used', () => {
  for (const [t, b] of [['open brave browser and open cartoon network website', 'Brave'], ['open cartoon network in brave', 'Brave'], ['Open youtube on Google Chrome', 'Chrome'], ['open microsoft edge and go to bbc.com', 'Edge'], ['Brave Browser', 'Brave'], ['Hey Sagi, uh open Bray Browser and open YouTube in that.', 'Brave'], ['firefox', 'Firefox'], ['open youtube', ''], ['open the edge of tomorrow page', ''], ['brave people of India', '']]) assert.equal(Act.browser(t), b, t);
});
test('a promise without any action is noticed', () => {
  for (const t of ['Let me try opening it one more time. Please wait a moment while I open https://www.cartoonnetwork.com in your current Brave tab.', "I'll open that for you now.", 'I will search for it.']) assert.ok(Act.promised(t), t);
  for (const t of ['The capital of France is Paris.', 'Opened cartoonnetwork.com in Brave.', 'Should I open it?', 'Let me know if you need more.', 'You can open the file yourself.']) assert.ok(!Act.promised(t), t);
});

const kit = { call() { }, json() { }, str: d => ({ type: 'string', description: d }), need: v => v, OUTSIDE: '' };
const Daily = vm.runInNewContext(read('daily.js') + ';Daily', { Date, Act: { T: {}, kit } });
test('times of daily jobs', () => {
  for (const [t, days, at, rest] of [['every morning at 8 read me the news', 'all', '08:00', 'read me the news'], ['Every weekday at 7:30 am, check my email', 'work', '07:30', 'check my email'], ['check the gold price every monday at 5 pm', '1', '17:00', 'check the gold price'], ['tell me a joke every evening', 'all', '18:00', 'tell me a joke'], ['every day at 9 PM tell me the cricket scores', 'all', '21:00', 'tell me the cricket scores'], ['daily at noon how is the weather', 'all', '12:00', 'how is the weather'], ['every day at 08:00', 'all', '08:00', ''], ['every sunday at 17:15', '0', '17:15', '']]) { const p = Daily.parse(t); assert.deepEqual([p.days, p.at, p.rest], [days, at, rest], t); }
  assert.equal(Daily.parse('what is the news'), null);
});
test('daily jobs run once, on the right days', () => {
  const j = { days: 'work', at: '08:00', last: '' }, d = (day, h, m = 0) => new Date(2026, 11, day, h, m); // December 23, 2026 is a Wednesday
  assert.ok(!Daily.due(j, d(23, 7, 59))); assert.ok(Daily.due(j, d(23, 8))); assert.ok(Daily.due(j, d(23, 19))); assert.ok(!Daily.due(j, d(23, 21))); assert.ok(!Daily.due(j, d(26, 9))); assert.ok(!Daily.due({ ...j, last: '2026-12-23' }, d(23, 9))); assert.ok(!Daily.due({ ...j, off: true }, d(23, 9))); assert.ok(Daily.due({ ...j, days: '6' }, d(26, 9)));
});
const Library = vm.runInNewContext(read('library.js') + ';Library', { Act: { T: {}, kit } });
test('my documents finds the right paper', () => {
  const docs = [{ path: 'C:/Users/b/Documents/House/Lease 2026.pdf', text: 'RENTAL AGREEMENT\nThis lease starts on March 1, 2026.\n' + 'General rules about pets and parking.\n'.repeat(80) + 'The lease ends on February 28, 2027. The tenant gives 60 days notice.' }, { path: 'C:/Users/b/Documents/Car insurance.docx', text: 'Policy number TX-48291-B. The insurance ends on May 3, 2027.' }, { path: 'C:/Users/b/Documents/Recipes.txt', text: 'Pulao: rice, peas, ghee.' }];
  const all = q => Library.rank(docs, q); assert.match(all('when does my lease end lease rental agreement end date expires').slice(0, 2).map(p => p.text).join(), /February 28, 2027/); assert.match(all('what is my car insurance policy number')[0].text, /TX-48291-B/); assert.equal(Library.rank(docs, 'passport').length, 0);
});
const appSet = { apps: [] }, Apply = vm.runInNewContext(read('apply.js') + ';Apply', { Act: { T: {}, kit }, set: appSet, saveSet() { }, fid: () => 'f' + Math.random().toString(36).slice(2), More: { task() { } }, Date });
test('job applications are added and changed', () => {
  Apply.put({ company: 'Google', role: 'Data Engineer' }); Apply.put({ company: 'google ', status: 'Interview' }); Apply.put({ company: 'Amazon', role: '=1+1' }); assert.equal(appSet.apps.length, 2); assert.equal(appSet.apps[0].status, 'Interview'); assert.equal(appSet.apps[0].role, 'Data Engineer');
  Apply.put({ company: 'Google', role: 'Analytics Engineer' }); assert.equal(appSet.apps.length, 3); assert.match(Apply.csv(), /"'=1\+1"/); assert.equal(Apply.status('they rejected me'), 'Rejected');
});

const Meeting = vm.runInNewContext(read('meeting.js') + ';Meeting', { Float32Array, Date });
test('meeting sound is cut at quiet moments', () => {
  const c = Meeting.cutter(), loud = () => new Float32Array(1600).fill(.1), still = () => new Float32Array(1600).fill(.0001), out = []; const feed = (f, n) => { for (let i = 0; i < n; i++) { const p = c.feed(f()); if (p) out.push(p.length / 16000); } };
  feed(still, 50); feed(loud, 30); feed(still, 30); assert.equal(out.length, 1); assert.ok(out[0] > 3 && out[0] < 7); feed(loud, 110); feed(still, 6); assert.equal(out.length, 2); feed(loud, 280); assert.equal(out.length, 3); assert.ok(out[2] <= 27.1); assert.equal(Meeting.parts('a\n'.repeat(20)).length, 1); assert.ok(Meeting.parts('some words in a line\n'.repeat(3000)).length > 2);
});

const Cal = vm.runInNewContext(read('cal.js') + ';Cal', { Intl, Date, Math });
const ics = (...e) => 'BEGIN:VCALENDAR\r\n' + e.map(x => 'BEGIN:VEVENT\r\n' + x.join('\r\n') + '\r\nEND:VEVENT\r\n').join('') + 'END:VCALENDAR';
const on = (cal, a, b) => [...Cal.between(Cal.parse(cal), Date.parse(a), Date.parse(b))].map(e => e.title + ' ' + e.start.toISOString().slice(0, 16));
test('calendar: one event, with a time zone, folded lines and escaped commas', () => {
  const c = ics(['UID:1', 'DTSTART;TZID=America/New_York:20261228T100000', 'DTEND;TZID=America/New_York:20261228T110000', 'SUMMARY:Dentist\\, Main', '  Street', 'LOCATION:Room 2', 'BEGIN:VALARM', 'SUMMARY:wrong', 'END:VALARM']);
  assert.deepEqual(on(c, '2026-12-28T00:00Z', '2026-12-29T00:00Z'), ['Dentist, Main Street 2026-12-28T15:00']);
  assert.deepEqual(on(c, '2026-12-29T00:00Z', '2026-12-30T00:00Z'), []);
});
test('calendar: a weekly meeting keeps its clock time when summer time starts', () => {
  const c = ics(['UID:2', 'DTSTART;TZID=America/New_York:20260105T090000', 'DURATION:PT30M', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=America/New_York:20260311T090000', 'SUMMARY:Standup'], ['UID:2', 'RECURRENCE-ID;TZID=America/New_York:20260316T090000', 'DTSTART;TZID=America/New_York:20260316T140000', 'DTEND;TZID=America/New_York:20260316T143000', 'SUMMARY:Standup moved']);
  assert.deepEqual(on(c, '2026-03-02T00:00Z', '2026-03-19T00:00Z'), ['Standup 2026-03-02T14:00', 'Standup 2026-03-04T14:00', 'Standup 2026-03-09T13:00', 'Standup moved 2026-03-16T18:00', 'Standup 2026-03-18T13:00']);
});
test('calendar: count, until, last Friday, the 31st, birthdays and every second week', () => {
  const run = (rule, start, a, b) => on(ics(['UID:3', 'DTSTART:' + start, 'RRULE:' + rule, 'SUMMARY:x']), a, b).map(s => s.slice(2, 12));
  assert.deepEqual(run('FREQ=DAILY;COUNT=3', '20260101T080000Z', '2026-01-01T00:00Z', '2026-02-01T00:00Z'), ['2026-01-01', '2026-01-02', '2026-01-03']);
  assert.deepEqual(run('FREQ=DAILY;UNTIL=20260103T080000Z', '20260101T080000Z', '2026-01-02T00:00Z', '2026-02-01T00:00Z'), ['2026-01-02', '2026-01-03']);
  assert.deepEqual(run('FREQ=MONTHLY;BYDAY=-1FR', '20260130T080000Z', '2026-05-01T00:00Z', '2026-07-01T00:00Z'), ['2026-05-29', '2026-06-26']);
  assert.deepEqual(run('FREQ=MONTHLY', '20260131T080000Z', '2026-01-01T00:00Z', '2026-06-01T00:00Z'), ['2026-01-31', '2026-03-31', '2026-05-31']);
  assert.deepEqual(run('FREQ=YEARLY', '19990612T080000Z', '2026-01-01T00:00Z', '2028-01-01T00:00Z'), ['2026-06-12', '2027-06-12']);
  assert.deepEqual(run('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU', '20260106T080000Z', '2026-06-01T00:00Z', '2026-07-01T00:00Z'), ['2026-06-09', '2026-06-23']);
  assert.deepEqual(run('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '20260130T080000Z', '2026-02-01T00:00Z', '2026-04-01T00:00Z'), ['2026-02-27', '2026-03-31']);
});
test('calendar: a holiday that lasts all day is shown on its day', () => {
  const c = ics(['UID:4', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Christmas']), l = Cal.between(Cal.parse(c), +new Date(2026, 11, 25), +new Date(2026, 11, 26));
  assert.match(Cal.words(l, +new Date(2026, 11, 25)), /^Friday, December 25\n- all day: Christmas$/);
  assert.equal(Cal.between(Cal.parse(c), +new Date(2026, 11, 26), +new Date(2026, 11, 27)).length, 0);
});

const Life = vm.runInNewContext(read('life.js') + ';Life', { Act: { kit: { str: d => ({ description: d }) }, T: {} }, More, Cal, set: {}, Date, Math, chats: () => [{ id: 'a', t: Date.UTC(2026, 10, 2, 12), title: 'Goa trip', m: [{ r: 'user', c: 'Plan a Goa trip in March' }, { r: 'assistant', c: 'Stay in Palolem for four nights.' }] }, { id: 'b', t: Date.UTC(2026, 9, 1), title: 'Resume', m: [{ r: 'user', c: 'Fix my resume' }] }], cur: { id: 'zz' }, Files: vm.runInNewContext(read('files.js') + ';Files', { console }) });
test('"Good morning" starts the summary, other messages do not', () => {
  for (const t of ['Good morning', 'good morning sagi!', 'Hey Sagi, good morning.', 'How is my day looking?', "what's important today?"]) assert.equal(Life.first(t)?.function.name, 'day_summary', t);
  for (const t of ['Write a good morning message for my sister', 'good', 'How was the day in 1947?']) assert.equal(Life.first(t), null, t);
});
test('days in words become dates', () => {
  const d = (x, n) => { const r = Life.range(x, n); return [Math.round((r.from - new Date().setHours(0, 0, 0, 0)) / 864e5), r.n].join(); };
  assert.equal(d('today'), '0,1'); assert.equal(d('tomorrow'), '1,1'); assert.equal(d('this week'), '0,7'); assert.equal(Life.range('next week').from.getDay(), 1); assert.equal(Life.range('friday').from.getDay(), 5);
  const r = Life.range('2026-12-28'); assert.equal(r.from.getMonth() + ' ' + r.from.getDate(), '11 28');
});
test('an older chat is found by its words', () => {
  const s = Life.old('what did we say about the goa trip'); assert.match(s, /November 2, 2026: Goa trip/); assert.match(s, /Palolem/); assert.doesNotMatch(s, /resume/i); assert.equal(Life.old('zebra'), '');
});

const Files = vm.runInNewContext(read('files.js') + ';Files', { console });
test('a short file is sent whole', () => {
  const r = Files.fit([{ name: 'a.txt', text: 'hello there' }], 'what is this');
  assert.equal(r.cut, false);
  assert.match(r.text, /hello there/);
});
test('from a long file, the part that answers the question is chosen', () => {
  const lines = Array.from({ length: 400 }, (_, i) => `Section ${i}. ` + 'The committee talked about ordinary matters and the weather. '.repeat(8));
  lines[277] += 'The refund deadline is April 19 for all customers.';
  const r = Files.fit([{ name: 'long.txt', text: lines.join('\n') }], 'When is the refund deadline?');
  assert.equal(r.cut, true);
  assert.match(r.text, /April 19/);
  assert.ok(r.text.length < 40000);
});

test('misheard words are put right', () => {
  const h = { 'Shut a reminder in one minute': 'Set a reminder in one minute', 'said he reminded in one minute': 'Set a reminder in one minute', 'may krishna maya on you too': 'Play krishna maya on YouTube', 'Can you speak in telugo?': 'Can you speak in Telugu?', 'open bray browser': 'open Brave browser', 'said the weather is nice': 'said the weather is nice', 'Shut the door': 'Shut the door', 'the song I like': 'the song I like', 'Can you speak in Telegram?': 'Can you speak in Telugu?', 'Send a message to Ravi in Telegram': 'Send a message to Ravi in Telegram', 'say hi to Ravi, send it in Telegram': 'say hi to Ravi, send it in Telegram', 'tell Ravi in Telegram that I am late': 'tell Ravi in Telegram that I am late', 'reply to Ravi in Telegram': 'reply to Ravi in Telegram' };
  for (const [a, b] of Object.entries(h)) assert.equal(Act.heard(a), b);
  assert.equal(Act.decide('Yes, okay, say it.'), true);
});

test('questions about the version of Sagi', () => {
  for (const t of ['What is the current update name?', 'Uh the version of Saghi.', 'What version are you?', 'which version of sagi', 'are you up to date', 'is there a new update?', "what's your version"]) assert.match(More.local(t) || '', /version/, t);
  for (const t of ['what is the current version of python', 'which version of windows do I have', 'update my resume', 'what is the latest update on the war', 'is there any news']) assert.equal(More.local(t), null, t);
});
test('a misheard yes while a question is open', () => {
  for (const t of ['S Reddit.', 'Yes, read it.', 'yes edit', 'No, I told Yes, read it, not edit.']) assert.equal(Act.decide(Act.reply(t)), true, t);
  assert.equal(Act.decide(Act.reply('non')), false); assert.equal(Act.decide(Act.reply('look on Reddit for it')), null);
});
test('code blocks are found, also while Sagi still writes', () => {
  const C = vm.runInNewContext(read('code.js') + ';Code', { esc: s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), conv: null });
  const b = C.blocks('Hi\n```python\nprint(1)\n```\nand\n```html\n<p>x'); assert.equal(b.length, 2); assert.equal(b[0].code, 'print(1)'); assert.equal(b[0].open, false); assert.equal(b[1].open, true); assert.equal(C.title(b[0]), 'Python');
  for (const [t, l] of [['<script>alert(1)</script>', 'html'], ['a = "<b>" # <i>', 'python'], ['-- <x>\nselect 1', 'sql'], ['x-- > 0', 'js'], ['#a{color:red}', 'css']]) assert.equal(C.paint(t, l).replace(/<\/?[bi](?: class="c[scn]")?>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)), t);
});
test('timers and seconds', () => {
  for (const [t, s] of [['Set the timer for fifty seconds.', 50], ["It's in fifteen seconds, set timer for fifteen seconds.", 15], ['set a timer for 5 minutes', 300], ['timer 30 seconds', 30], ['start a twenty five minute timer', 1500], ['Set a timer for one and a half minutes', 90], ['set a timer for half a minute', 30], ['set a 10 minute timer', 600]]) { const box = load(); assert.match(box.More.local(t) || '', /^Timer set for/, t); assert.ok(Math.abs(box.set.tasks[0].due - Date.now() - s * 1e3) < 3000, t + ' ' + (box.set.tasks[0].due - Date.now())); }
  const box = load(); assert.match(box.More.local('Do one thing. Set a reminder for after one minute for drink some water.') || box.More.local('Set a reminder for after one minute for drink some water.'), /Drink some water/);
  assert.match(load().More.local('remind me in 50 seconds to check the rice'), /in (?:50|49) seconds: Check the rice/);
  for (const t of ['what is a timer', 'buy a kitchen timer for mom']) assert.equal(load().More.local(t), null, t);
  assert.match(More.local('Yes, Sagi, can you unlock, please?') || More.local('can you unlock the screen please'), /cannot unlock/);
});
test('simple orders need no AI', () => {
  const Q = quick(More);
  for (const [t, a, p] of [['How can you set the volume for hundred percent?', 'set_volume', 100], ['Sagi set the volume for a hundred percent.', 'set_volume', 100], ['set volume to 30', 'set_volume', 30], ['turn the volume down please', 'volume_down'], ['Uh Sagi, can you lock the screen, please?', 'lock'], ['volume up', 'volume_up'], ['next song', 'next_song'], ['pause the music', 'play_pause'], ['make the sound twenty five percent', 'set_volume', 25]]) { const d = Q.direct(t); assert.equal(d?.args.action, a, t); if (p != null) assert.equal(d.args.percent, p, t); }
  for (const t of ['what is the volume of a sphere', 'unlock the screen', 'lock the door reminder', 'play Krishna Maya', 'how are you']) assert.equal(Q.direct(t), null, t);
  assert.equal(Act.claimed('Done! Your screen is now locked. Would you like me to do anything else?'), true); assert.equal(Act.claimed('Tokyo is the capital of Japan.'), false);
});
test('the owner can stop Sagi by voice while she speaks', () => {
  for (const t of ['Sagi', 'Hey Sagi', 'Hey, soggy.', 'stop', 'Okay, stop.', 'Sagi stop', 'wait wait', 'Saggy, please stop']) assert.equal(Wake.halts(t, 'The weather in Dallas is nice today.'), true, t);
  for (const t of ['', 'song', 'the weather in Dallas is', 'I would like you to never stop telling me stories']) assert.equal(Wake.halts(t, 'The weather in Dallas is nice'), false, t);
  assert.equal(Wake.halts('the bus stop', 'Go to the bus stop on Main Street'), false); assert.equal(Wake.halts('I am Sagi', 'I am Sah-ghee, your helper'), false);
});
test('unfinished sentences wait for the rest', () => {
  const HALF = vm.runInNewContext(read('app.js').match(/const HALF=(\/.*\/i);/)[1]);
  for (const t of ['So my current question is', 'So my next question.', 'I want to compare you with', 'Set a reminder to', 'What is the difference between you and']) assert.ok(HALF.test(t), t);
  for (const t of ['What is this about?', 'Turn it on.', 'What are you waiting for?', 'How are you?', 'I think so.', 'Set a reminder in one minute to drink water.']) assert.ok(!HALF.test(t), t);
});
test('poems are heard, notes about tools are not, and "yeah" is not German', () => {
  const src = read('app.js'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const box = vm.createContext({ set: { lang: '' } });
  vm.runInContext('let spoke="en";const isIndian=l=>/^(?:te|hi|ta|kn|ml)$/.test(l);\n' + cut('const brief=', '\n') + '\n' + cut('const letters=', '\nObject.assign') + '\n' + cut('const VERSE=', '// No English copy') + '\n' + cut('const ownName=', '\n') + ';Object.assign(this,{oneLetters,ownName,brief,clean,unbox,VERSE});', box);
  assert.equal(box.brief('Ja.', 'de'), true); assert.equal(box.brief('Ich spreche jetzt deutsch mit dir', 'de'), false); assert.equal(box.brief('సరే', 'te'), false);
  const poem = 'అటజని కాంచె భూమిసురుడు', f = '```';
  for (const l of ['text', '']) assert.match(box.unbox('ఇదిగో.\n' + f + l + '\n' + poem + '\n' + f), new RegExp('^ఇదిగో.\n' + poem + '\\n?$'));
  assert.equal(box.unbox(f + 'text\none\ntwo\nthree\n' + f), 'one\ntwo\nthree');
  assert.equal(box.unbox(f + 'python\nprint(1)\n' + f), f + 'python\nprint(1)\n' + f);
  assert.equal(box.clean('సరే. ( [App: Tool output: Audio playback of the poem] )').trim(), 'సరే.'); assert.equal(box.clean('Okay ( )').trim(), 'Okay'); assert.equal(box.clean('[App Store](https://a.b) f( )'), '[App Store](https://a.b) f( )'); assert.equal(box.clean(f + '\nx = ( )\n' + f), f + '\nx = ( )\n' + f);
  assert.equal(box.clean('సరే, చెప్పండి.\n\n(followed by a line in round brackets)'), 'సరే, చెప్పండి.'); assert.equal(box.clean('Hi.\n(followed by a li'), 'Hi.');
  assert.equal(box.oneLetters('అదే కదా सही పేరు', 'te'), 'అదే కదా సహీ పేరు'); assert.equal(box.ownName('నన్ను Bhanu Vejendla గారు చేశారు', 'te'), 'నన్ను భాను వేజండ్ల గారు చేశారు'); assert.equal(box.ownName('Bhanu Vejendla made me', 'en'), 'Bhanu Vejendla made me');
  for (const t of ['ఆ పద్యం చదువు', 'tell me a story', 'एक कहानी सुनाओ']) assert.ok(box.VERSE.test(t)); assert.ok(!box.VERSE.test('write an email to my manager'));
  for (const t of ['search it', 'వెతుకు', 'Can you search online?']) assert.ok(Act.wants(t), t); for (const t of ['I like research', 'Google Chrome open']) assert.ok(!Act.wants(t), t); assert.ok(Act.wants('busca en internet'));
});
test('one wrong guess does not change the language of the owner', () => {
  const src = read('app.js'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const box = vm.createContext({ set: {}, saveSet() {}, Extra: { need() {} }, chats: () => [], models: [] });
  vm.runInContext(cut('const NAMED=', '\n') + '\n' + cut('function named1', '\nconst mine') + '\nconst isIndian=l=>/^(?:te|hi|ta|kn|ml|bn|gu|pa|mr|or)$/.test(l||"");\n' + cut('const letters=', '\nObject.assign') + '\n' + cut('const oneTongue=', '\n') + ';this.near=near;this.named1=named1;this.oneTongue=oneTongue;', box);
  for (const t of ['నీకు తెలుగు ఎంత బాగా వచ్చు చెప్పు', 'రేపు ఉదయం నాకు గుర్తు చెయ్యి']) box.near(t); assert.equal(box.set.near, 'te');
  box.near('जो मैं क्या बात कर रहो कि तिर्को क्या कौनसा काम आता करके मैं पूछरो'); assert.equal(box.set.near, 'te');
  assert.equal(box.named1('नेनुनेतो तॆलुगुलो माट्लाडा हिंदीलो कादु'), 'te'); assert.equal(box.named1('speak in Telugu, not Hindi'), 'te'); assert.equal(box.named1('can you talk in hindi'), 'hi'); assert.equal(box.named1('how are you'), '');
  box.set = {}; box.near('मेरे साथ हिंदी में बात करो'); assert.equal(box.set.near, 'hi'); box.near('Telugu lo matladu, Hindi kadu'); box.near('తెలుగులో మాట్లాడు'); assert.equal(box.set.near, 'te');
  assert.equal(box.oneTongue('సరే, తెలుగులోనే మాట్లాడతాను.\n\n(Okay, from now on I will speak only in Telugu.)'), 'సరే, తెలుగులోనే మాట్లాడతాను.'); assert.equal(box.oneTongue('సరే. (Okay, from now'), 'సరే.'); assert.equal(box.oneTongue('ఇది (USB) కేబుల్.'), 'ఇది (USB) కేబుల్.');
});
test('one time, said in many ways', () => {
  for (const [t, d] of [['at quarter past 5 to go', '12 23 17 15'], ['at half past 6 to go', '12 23 18 30'], ['at quarter to 7 to go', '12 23 18 45'], ['at 20 to 7 to go', '12 23 18 40'], ['at 5 30 pm to go', '12 23 17 30'], ['at 530 pm to go', '12 23 17 30'], ['in 1 hour 30 minutes to leave', '12 23 12 0'], ['in one hour and 30 minutes to leave', '12 23 12 0'], ['in 1 hour and a half to go', '12 23 12 0'], ['in 3 days to call', '12 26 9 0'], ['in 3 days at 5 pm to call', '12 26 17 0'], ['next week to call', '12 28 9 0'], ['next month to pay', '1 1 9 0'], ['on the 15th to pay', '1 15 9 0'], ['this weekend to clean', '12 26 9 0'], ['christmas to call dad', '12 25 9 0'], ['to go to the 5 pm meeting at 4:30 pm', '12 23 16 30']]) assert.equal(at(t), d, t);
  assert.match(load().More.local('remind me to go to the 5 pm meeting at 4:30 pm'), /Go to the 5 pm meeting/); assert.match(load().More.local('remind me in 1 hour 30 minutes to leave'), /: Leave\.$/);
});
test('alarms and cancelling need no AI', () => {
  const b = load(), say = t => b.More.local(t);
  assert.match(say('wake me up at 6 tomorrow'), /tomorrow at 6 AM/); assert.match(say('set alarm for tomorrow 5 30 am'), /tomorrow at 5:30 AM/); say('remind me tomorrow at 10 to call the dentist'); say('remind me tomorrow at 11 to pay rent'); say('set a timer for 10 minutes');
  assert.match(say('how much time is left on the timer'), /left\.$/); assert.match(say('cancel the timer'), /timer for 10 minutes/); assert.match(say('cancel the reminder'), /Which one/); assert.match(say('the dentist one'), /cancelled "Call the dentist"/i);
  assert.match(say('delete the 5:30 alarm'), /5:30/); assert.match(say('cancel the rent reminder'), /Pay rent/); assert.match(say('cancel all alarms'), /Wake up/); assert.equal(say('what are my reminders'), 'You have no reminders now.');
  for (const t of ['stop', 'cancel', 'cancel that', 'delete the file report.pdf', 'cancel my meeting tomorrow', 'clear the chat', 'why did my alarm not ring', 'delete my last email', 'what is an alarm']) assert.equal(say(t), null, t);
});
test('the clock, the date and sums are exact', () => {
  const { More } = load(), say = t => More.local(t);
  assert.match(say('what time is it'), /^It is \d+:\d\d [AP]M\.$/); assert.match(say('what time is it in India'), /^In India it is .*day\.$/); assert.match(say('what is the date today'), /^Today is /);
  for (const [t, v] of [['what is 25 percent of 80', '20.'], ["what's 347 x 28", '9,716.'], ['twenty five plus seventeen', '42.'], ['20% off 50', 'You pay 40 and save 10.'], ['(3+4)*12', '84.'], ['5 minus 9', '-4.']]) assert.equal(say(t), v, t);
  for (const t of ['12/25', '24/7', '9-5', 'one and two', 'covid 19', 'what is the time complexity of sorting', 'what is the best time', '2026-12-25', 'what is the capital']) assert.equal(say(t), null, t);
});
test('orders for the volume', () => {
  const Q = quick(More);
  for (const [t, a] of [['increase volume by 10', 'volume_up'], ['reduce the volume by 20 percent', 'volume_down'], ['mute', 'mute'], ['unmute the computer', 'mute'], ['too loud', 'volume_down'], ['skip this song', 'next_song']]) assert.equal(Q.direct(t)?.args.action, a, t);
  assert.equal(Q.direct('turn volume up to 80').args.percent, 80);
});
test('timers with seconds, dates with a slash, alarms on a day', () => {
  for (const [t, s] of [['set a timer for 5 minutes and 30 seconds', 330], ['timer 1 minute 30 seconds', 90], ['set a timer for 1 hour 20 minutes', 4800], ['set a timer for 1 hour and 20 minutes', 4800]]) { const b = load(); b.More.local(t); assert.ok(Math.abs(b.set.tasks[0].due - Date.now() - s * 1e3) < 3000, t + ' ' + (b.set.tasks[0].due - Date.now())); }
  for (const [t, d] of [['on 12/28 at 5 pm to call', '12 28 17 0'], ['on 28/12 to call', '12 28 9 0'], ['tomorrow night to call', '12 24 20 0'], ['5 minutes before 6 to go', '12 23 17 55'], ['in 5 to call', '12 23 10 35']]) assert.equal(at(t), d, t);
  const b = load(); b.More.local('set an alarm for monday at 8'); const d = new Date(b.set.tasks[0].due); assert.equal(d.getDay(), 1); assert.equal(d.getHours(), 8); assert.match(load().More.local("remind me at 25 o'clock to go"), /did not understand the time/);
});
test('reminders that come again', () => {
  for (const [t, w, what] of [['remind me every day at 8 to take vitamins', 'every day at 8 AM', 'Take vitamins'], ['set a daily reminder at 9 pm to lock the door', 'every day at 9 PM', 'Lock the door'], ['every night at half past nine remind me to lock the door', 'every day at 9:30 PM', 'Lock the door'], ['every monday and wednesday at 6 pm remind me to go to the gym', 'every Monday and Wednesday at 6 PM', 'Go to the gym'], ['remind me every 2 hours to stretch', 'every 2 hours', 'Stretch'], ['remind me every other day to run', 'every 2 days', 'Run'], ['remind me on the 5th of every month to pay the card', 'every month on day 5 at 9 AM', 'Pay the card'], ['wake me up every weekday at 6:30', 'Monday to Friday at 6:30 AM', 'Wake up']]) { const b = load(), r = b.More.local(t); assert.ok(r?.includes(w), t + ' => ' + r); assert.equal(b.set.tasks[0].text, what, t); assert.ok(b.set.tasks[0].rep && b.set.tasks[0].due > Date.now(), t); }
  const d = [0, 1, 2, 3, 4, 5, 6], next = (rep, y, m, x, h) => { const r = new Date(More.again(rep, +new Date(y, m, x, h))); return [r.getMonth() + 1, r.getDate(), r.getHours()].join(' '); };
  assert.equal(next({ d, h: 8, mi: 0 }, 2026, 11, 23, 8), '12 24 8'); assert.equal(next({ d, h: 8, mi: 0 }, 2026, 11, 23, 7), '12 23 8'); assert.equal(next({ day: 31, h: 9, mi: 0 }, 2027, 1, 1, 10), '2 28 9'); assert.equal(next({ d: [1], h: 9, mi: 0 }, 2026, 11, 28, 9), '1 4 9');
  for (const t of ['read me the news every day at 8', 'how can i remind me every day', 'tell me the weather every morning']) assert.equal(load().More.local(t), null, t);
});
test('repeating words from the AI are understood', () => {
  const { More } = load(); for (const [t, w] of [['every weekdays at 10:00', 'Monday to Friday at 10 AM'], ['every monday to friday at 6 pm', 'Monday to Friday at 6 PM'], ['every mondays at 9', 'every Monday at 9 AM'], ['daily at 07:15', 'every day at 7:15 AM']]) { const r = More.repeats(t); assert.equal(r && More.often(r.rep), w, t); }
});
test('remembering and forgetting by saying it', () => {
  const b = load(), say = t => b.More.local(t);
  assert.match(say('Remember that I like short answers.'), /I will remember: I like short answers/); assert.match(say('what do you remember about me?'), /- I like short answers/); assert.equal(say('remember my password is abc123').includes('did not save'), true); assert.equal(b.set.notes.length, 1);
  assert.match(say('forget that I like short answers'), /I forgot/); assert.equal(b.set.notes.length, 0); assert.match(say('remember to call mom at 5'), /remind you .*Call mom/); say('remember I live in Dallas'); assert.match(say('forget everything about me'), /Should I/); assert.match(say('yes'), /Done/); assert.equal(b.set.notes.length, 0);
  for (const t of ['forget it', 'do you remember me', 'remember when we talked about dogs', 'yes']) assert.equal(say(t), null, t);
});
test('orders for the computer, routines and typing', () => {
  const Q = quick(load().More, { routines: { party: ['set volume to 80'] } }), d = t => { const r = Q.direct(t); return r && [r.name || 'control_pc', r.args.action || r.args.page || r.args.key || r.args.text, r.args.percent ?? r.args.name ?? r.args.app ?? ''].join('|'); };
  for (const [t, w] of [['set brightness to 70', 'control_pc|set_brightness|70'], ['make the screen brighter', 'control_pc|brightness_up|'], ['dim the screen', 'control_pc|brightness_down|'], ['put the computer to sleep', 'control_pc|sleep|'], ['shut down the computer', 'control_pc|shut_down|'], ['Turn off my laptop please', 'control_pc|shut_down|'], ['restart the pc', 'control_pc|restart|'], ['cancel the shutdown', 'control_pc|cancel_shut_down|'], ['take a screenshot', 'control_pc|screenshot|'], ['open bluetooth settings', 'open_settings|bluetooth|'], ['open wi-fi settings', 'open_settings|wifi|'], ['Type hello from Sagi', 'type_text|hello from Sagi|'], ['type Meeting at 5 in notepad', 'type_text|Meeting at 5|notepad'], ['press enter', 'type_text|enter|'], ['movie mode', 'run_routine|start|movie'], ['start my work mode', 'run_routine|start|work'], ['party', 'run_routine|start|party'], ['When I say chill mode, set the volume to 20 and play lofi music', 'run_routine|save|chill mode'], ['delete party mode', 'run_routine|delete|party'], ['what routines do you have', 'run_routine|list|'], ['what is the weather in Dallas, Texas today?', 'weather_now||'], ['weather tomorrow', 'weather_now||'], ['open notepad', 'open_app||notepad'], ['Open YouTube please', 'open_website||'], ['open vs code', 'open_app||Visual Studio Code']]) assert.equal(d(t), w, t);
  for (const t of ['what type of dog is this', 'type of music', 'work', 'sleep', 'how do I shut down a server', 'what is screen brightness', 'restart', 'turn off the lights', 'write a poem about sleep', 'play a game mode', 'I like movie mode in my tv', 'open the document settings.txt', 'study tips']) assert.equal(d(t), null, t);
  assert.deepEqual([...Q.direct('when i say chill mode, set the volume to 20, open spotify and play rock and roll').args.steps], ['set the volume to 20', 'open spotify', 'play rock and roll']);
});
test('videos and pictures', () => {
  const See = vm.runInNewContext(read('see.js') + ';See', { Act: { T: {}, kit: { str: x => x } }, cur: { m: [{ pics: [1, 2, 3] }] }, More: load().More });
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ']) assert.equal(See.id(u), 'dQw4w9WgXcQ', u);
  assert.equal(See.id('https://www.youtube.com/@name'), ''); assert.equal(See.first('open https://youtu.be/dQw4w9WgXcQ'), null); assert.equal(See.first('sum up https://youtu.be/dQw4w9WgXcQ').function.arguments.video, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(See.match('show me pictures of the taj mahal').args.words, 'the taj mahal'); assert.equal(See.match('save the second one').args.number, 2); assert.equal(See.match('save picture three').args.number, 3); assert.equal(See.match('save the last one').args.number, 3);
  for (const [t, w] of [['Uh, pull out the pictures of Mount Rashmore', 'mount rashmore'], ['the pictures of mount rushmore', 'mount rushmore'], ['can i see some photos of a tiger', 'a tiger']]) assert.equal(See.match(t.toLowerCase(), t.toLowerCase())?.args.words, w, t);
  for (const t of ['how do i delete photos of old trips', 'delete the pictures of the car', 'what are the best photos of 2026', 'i like pictures of cats', 'show me pictures of my dog', 'save the file', 'picture this', 'find photos in my folder']) assert.equal(See.match(t), null, t);
  const long = Array.from({ length: 3000 }, (_, i) => [i * 4, 'these are some words number ' + i]), s = See.script(long); assert.ok(s.text.length <= 16000 && s.part < 50); assert.match(s.text, /^\[0:00\]/); assert.ok(/\[19\d:/.test(s.text.split('\n').at(-1))); assert.equal(See.script(long.slice(0, 20)).part, 100);
});
test('pictures are opened by saying it', () => {
  const S = pics => vm.runInNewContext(read('see.js') + ';See', { Act: { T: {}, kit: { str: x => x } }, cur: { m: [{ pics }] }, More: load().More }), See = S([1, 2, 3]), a = t => { const r = See.match(t, t); return r && r.args.action + (r.args.number || ''); };
  for (const [t, w] of [['open the first picture', 'open1'], ['show me the second one', 'open2'], ['open picture three', 'open3'], ['let me see the last one', 'open3'], ['show me more pictures', 'more'], ['next set', 'more'], ['save the first one', 'save1']]) assert.equal(a(t), w, t);
  for (const t of ['next', 'close it', 'open the door', 'show me the first chapter', 'more']) assert.equal(a(t), null, t); assert.equal(S(undefined).match('open the first picture', ''), null);
});
test('the morning call is set by saying it', () => {
  const all = [0, 1, 2, 3, 4, 5, 6], work = [1, 2, 3, 4, 5];
  for (const [t, h, mi, days] of [['Morning call at 7:30', 7, 30, all], ['call me every morning at 8', 8, 0, all], ['set a morning call for 6', 6, 0, all], ['Give me a morning call at 7 on weekdays', 7, 0, work], ['call me every weekday at 8 am', 8, 0, work], ['turn on the morning call', 8, 0, all], ['change my morning call to 9', 9, 0, all], ['morning call at half past six', 6, 30, all], ['daily briefing at 7 am', 7, 0, all]]) { const b = load(), r = b.More.local(t); assert.match(r || '', /I will call you/, t + ' => ' + r); assert.deepEqual([b.set.call.h, b.set.call.mi, b.set.call.days.join()], [h, mi, days.join()], t); assert.equal(b.set.call.off, false); }
  const b = load(); b.More.local('morning call at 7 on weekdays'); assert.match(b.More.local('when is my morning call'), /Monday to Friday at 7 AM/); b.More.local('change the morning call to 7:45'); assert.equal(b.set.call.days.length, 5); assert.match(b.More.local('turn off the morning call'), /No more/); assert.equal(b.set.call.off, true);
  for (const t of ['remind me every morning at 8 to call mom', 'wake me up every morning at 7', 'call mom', 'what is a morning call', 'read me the news every morning']) { const x = load(); x.More.local(t); assert.equal(x.set.call, undefined, t); }
  const { Morning: M } = load(), c = { h: 8, mi: 0, days: work, off: false, last: '' }, at = (d, h, m) => new Date(2026, 11, d, h, m);
  assert.equal(M.due(c, at(24, 7, 59)), false); assert.equal(M.due(c, at(24, 8, 0)), true); assert.equal(M.due(c, at(24, 10, 59)), true); assert.equal(M.due(c, at(24, 11, 5)), false); assert.equal(M.due(c, at(26, 8, 0)), false); assert.equal(M.due({ ...c, last: '2026-12-24' }, at(24, 8, 5)), false); assert.equal(M.due({ ...c, off: true }, at(24, 8, 5)), false);
  assert.equal(M.weather('Weather for Dallas\nNow: 31.4 \u00b0F, feels like 25 \u00b0F, clear sky, wind 5 mph\nThursday, Dec 24: rain, high 50.2 \u00b0F, low 30 \u00b0F, chance of rain or snow 60%'), 'It is 31 degrees outside, clear sky. Today goes up to 50, with a 60 percent chance of rain or snow. Take an umbrella.');
  assert.equal(M.mail(['3 unread from the last 2 days. The newest:\nid 1-inbox-9 | From: "Asha Rao" <asha@x.com> | Dinner on Friday\nid 1-inbox-8 | From: Shop <newsletter@shop.com> | Sale']), 'You have 3 new emails. From people: Asha Rao, about "Dinner on Friday".'); assert.equal(M.mail(['No new unread email.']), 'No new email.');
});
test('bills, important dates and spending', () => {
  const b = load(), say = t => b.More.local(t), last = () => b.set.bills.at(-1);
  for (const [t, name, a, cur, day] of [['My rent is 1450 dollars on the 1st', 'rent', 1450, '$', 1], ['my rent is $1,450 due on the first of every month', 'rent', 1450, '$', 1], ['Add a bill: internet 60 dollars on the 15th', 'internet', 60, '$', 15], ['The electricity bill is 2,300 rupees on the 5th of every month', 'electricity', 2300, '\u20b9', 5], ['I pay 15.99 dollars for Netflix every month on the 20th', 'netflix', 15.99, '$', 20]]) { const x = load(), r = x.More.local(t); assert.match(r || '', /^Saved/, t + ' => ' + r); const k = x.set.bills[0]; assert.deepEqual([k.name.toLowerCase(), k.a, k.cur, k.day], [name, a, cur, day], t); }
  for (const [t, name, d] of [['My passport ends in March 2027', 'passport', '2027-03-31'], ['my visa expires on June 5, 2027', 'visa', '2027-06-05'], ['My driving license will expire on 12/28/2027', 'driving license', '2027-12-28'], ['our car insurance is valid until 3 May 2027', 'car insurance', '2027-05-03']]) { const x = load(), r = x.More.local(t); assert.match(r || '', /^Saved: your/, t + ' => ' + r); assert.deepEqual([x.set.bills[0].name.toLowerCase(), x.set.bills[0].date], [name, d], t); }
  say('my rent is 1450 dollars on the 1st'); say('add a bill internet 60 dollars on the 15th'); say('my passport ends in march 2035'); assert.match(say('what bills are due'), /Every month that is \$1,510/); assert.match(say('how much are my bills'), /\$1,510/); assert.match(say('when does my passport expire'), /Your passport ends in \d+ days/);
  assert.match(say('I paid the rent'), /Rent is paid.*next one/); assert.match(say('I spent 40 dollars on food'), /for food\. This month you spent \$1,490/); assert.match(say('I spent $12.50 for coffee today'), /coffee/); assert.match(say('how much did I spend on food this month'), /\$40 on food/); assert.match(say('how much did I spend this month'), /\$1,502\.50/);
  assert.match(say('delete the internet bill'), /removed internet/i); assert.equal(b.set.bills.length, 2); assert.match(load().More.local('my rent is 900 dollars'), /On which day/);
  for (const t of ['my salary is 5000 dollars on the 1st', 'how much is a visa', 'the movie ends in 10 minutes', 'my meeting ends at 5', 'what is a bill', 'who is bill gates', 'delete the email about the bill', 'send an email about the rent', 'I paid attention', 'how do I pay taxes', 'my phone is dead', 'add milk to my list', 'the war ends in may', 'I bought a car', 'my friend is due in may', 'what does my contract say']) { const x = load(); x.Bills.order(t) && assert.fail(t + ' => ' + x.Bills.order(t)); }
  const D = (y, m, d) => new Date(y, m, d, 10), B = load().Bills, r = { kind: 'bill', name: 'rent', day: 31, from: '2026-01-01' }, k = x => x && [x.getMonth() + 1, x.getDate()].join('/');
  assert.equal(k(B.due(r, D(2026, 1, 20))), '2/28'); assert.equal(k(B.due({ ...r, paid: '2026-02-28' }, D(2026, 1, 28))), '3/31'); assert.equal(k(B.due(r, D(2026, 2, 5))), '2/28'); assert.equal(k(B.due(r, D(2026, 2, 12))), '3/31');
});
test('warnings before a bill and before a passport ends', () => {
  const b = load(); b.More.local('my rent is 1450 dollars on the 15th'); const l = b.set.tasks.filter(t => t.bill); assert.ok(l.length >= 1 && l.length <= 2 && l.every(t => t.due > Date.now() && new Date(t.due).getHours() === 9), JSON.stringify(l));
  assert.doesNotMatch(b.More.listText(), /Rent/); b.More.local('I paid the rent'); assert.ok(b.set.tasks.filter(t => t.bill).every(t => t.due > Date.now() + 864e5 * 5 || new Date().getDate() > 20)); b.More.local('delete the rent bill'); assert.equal(b.set.tasks.length, 0);
  b.More.local('my passport ends in march 2029'); assert.deepEqual(b.set.tasks.map(t => t.text.match(/ends (.*?)(?:, on|$)/)[1]), ['in 90 days', 'in 30 days', 'in 7 days', 'tomorrow', 'today']);
});
test('live translator orders', () => {
  const box = { TNAME: { en: 'English', te: 'Telugu', hi: 'Hindi', es: 'Spanish', fr: 'French', ja: 'Japanese' }, isIndian: l => /^(te|hi)$/.test(l), mine: () => 'en', KIN: {}, conv: null, spoke: 'en', letters: t => /[\u0C00-\u0C7F]/.test(t) ? 'te' : /[\u0900-\u097F]/.test(t) ? 'hi' : '', plainEnglish: t => /\b(?:the|is|you)\b/i.test(t) }; box.kin = box.letters; vm.createContext(box); vm.runInContext(read('interpret.js') + ';globalThis.I = Interpret', box);
  const pair = t => { const p = box.I.pair(t); return Array.isArray(p) ? p.join() : p; }; for (const [t, w] of [['translate between English and Spanish', 'en,es'], ['Be my translator for Telugu', 'en,te'], ['translate for us from hindi to english', 'hi,en'], ['English Telugu translator', 'en,te'], ['start translator', 'ask'], ['translate this to Spanish', null], ['how do you say hello in French', null], ['open google translator', null]]) assert.equal(pair(t), w, t);
  assert.equal(box.I.heard('\u0C28\u0C3E\u0C15\u0C41', ['en', 'te']), 'te'); assert.equal(box.I.heard('where is the bank', ['es', 'en']), 'en'); box.spoke = 'es'; vm.runInContext('spoke="es"', box); assert.equal(box.I.heard('gracias', ['en', 'es']), 'es');
});
test('a bill or a date without a day asks for it, and the next words complete it', () => {
  const b = load(); assert.match(b.More.local('my phone bill is 45 dollars'), /On which day/); assert.match(b.More.local('on the 12th'), /Saved: phone, \$45, every month on the 12th/); assert.match(b.More.local('my driving license expires next month'), /On which date/); assert.match(b.More.local('january 20'), /your driving license ends on January 20/);
  assert.match(b.More.local('I spent 20 on lunch'), /\$20 for lunch/); assert.match(b.More.local('did I pay the phone bill'), /did not tell me/); assert.match(b.More.local('remove phone'), /removed phone/); assert.equal(load().More.local('remove phone'), null); assert.equal(load().More.local('on the 12th'), null);
});
test('the logic for the phone loads without a page', async () => {
  const { execFileSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), box = {}; vm.createContext(box); vm.runInContext(execFileSync(process.execPath, [fileURLToPath(new URL('phone-logic.mjs', import.meta.url))], { encoding: 'utf8' }), box);
  const say = t => JSON.parse(box.sagiLocal(t, '{}')).r; assert.match(say('remind me every day at 8 to take my vitamins'), /every day at 8 AM/); assert.match(say('call me every morning at 7'), /Tap it/); assert.equal(say('start meeting notes'), ''); assert.match(JSON.parse(box.sagiLocal('what is on my list', JSON.stringify({ tasks: [{ id: 'abc123', text: 'Task from the PC', due: 0, done: false }] }))).r, /Task from the PC/); assert.match(say('what is 8 am EST in IST'), /6:30 PM|5:30 PM/); assert.equal(box.sagiPair('translate between English and Spanish', 'en'), 'en,es');
});
test('a backup brings back bills and spending, and skips broken ones', () => {
  const b = load(); b.More.local('my rent is 1450 dollars on the 1st'); b.More.local('my passport ends in march 2029'); b.More.local('I spent 40 dollars on food'); const s = JSON.parse(JSON.stringify(b.set)); s.bills.push({ kind: 'bill', name: 'x' }, null, { kind: 'bad', name: 'y', day: 3 }); s.spent.push({ t: 1 });
  const c = load(); c.Bills.restore(s); c.Bills.restore(s); assert.equal(c.set.bills.map(x => x.name).join(), 'rent,passport'); assert.equal(c.set.spent.length, 1); assert.match(c.More.local('what bills are due'), /\$1,450/); assert.ok(c.set.tasks.some(t => t.bill)); load().Bills.restore({});
});
test('Sagi speaks up: meetings and awaited emails', () => {
  const b = load(), say = t => b.More.local(t); assert.match(say('Tell me when Raj emails me'), /when Raj sends an email/); assert.match(say('let me know if I get an email from Asha Rao'), /Asha Rao/); assert.match(say('tell me about important emails'), /important/); assert.match(say('warn me 15 minutes before meetings'), /15 minutes before/); assert.match(say('remind me half an hour before every meeting'), /30 minutes/); assert.match(say('who do you watch for'), /Raj and Asha Rao send an email.*important.*30 minutes/);
  const box = 'id 1-inbox-9 | From: Raj Kumar <raj@x.com> | Dinner\nid 1-inbox-8 | From: Shop <news@shop.com> | URGENT sale today\nid 1-inbox-7 | From: HR Lee <lee@corp.com> | Interview tomorrow\nid 1-inbox-3 | From: Raj Kumar <raj@x.com> | Old', a = b.set.alert;
  assert.equal(b.Alert.mails(box, 0, a).say.length, 0); const r = b.Alert.mails(box, 5, a); assert.equal(r.top, 9); assert.equal(r.say.join(' '), 'Raj Kumar sent you an email: Dinner. It looks important. HR Lee sent you an email: Interview tomorrow.');
  assert.match(say('stop telling me about Raj'), /no longer watch for emails from Raj/); assert.equal(b.Alert.mails(box, 5, a).say.length, 1);
  const now = Date.now(), ev = [{ title: 'Standup', start: new Date(now + 9 * 6e4), place: 'https://zoom.us/j/1' }, { title: 'Dentist', start: new Date(now + 28 * 6e4), place: '12 Main St, Dallas' }, { title: 'Later', start: new Date(now + 50 * 6e4), place: '' }, { title: 'Holiday', day: true, start: new Date(now), place: '' }]; a.before = 10;
  const m = b.Alert.meetings(ev, a, now); assert.equal(m.map(x => x[1]).join(' '), 'In 9 minutes: Standup. In 28 minutes: Dentist, at 12 Main St. Time to go.'); a.told.push(m[0][0], m[1][0]); assert.equal(b.Alert.meetings(ev, a, now).length, 0);
  for (const t of ['tell me when the bus comes', 'tell me when it rains', 'tell me about emails', 'remind me before 5 to call Mom', 'let me know if you are ready', 'tell me about Raj']) assert.equal(b.Alert.order(t), null, t);
});
test('Sagi knows the voice of the owner', async () => {
  const b = load(), V = (a, z = 0) => Array.from({ length: 60 }, (_, i) => i < 30 ? a : z).join(); let voice = V(1, .1); b.converse = () => {}; b.toast = () => {}; b.fetch = async p => ({ ok: true, text: async () => p === '/who' ? voice : 'ready' }); b.conv = {}; b.set.name = 'Bhanu'; const long = { byteLength: 32000 * 3 };
  assert.equal(b.Me.blocks('read_email'), false); assert.match(b.More.local('\\ Learn my voice.'), /One moment/); await new Promise(r => setTimeout(r, 400)); assert.match(b.conv.tell, /four sentences/); assert.match(b.More.local('some words'), /too short/); for (let i = 0; i < 4; i++) { await b.Me.hear(long); var r = b.More.local('some words here'); } assert.match(r, /I know your voice now/); assert.equal(b.set.me.length, 60);
  await b.Me.hear(long); assert.equal(b.Me.blocks('read_email'), false); voice = V(0, 1); await b.Me.hear(long); assert.equal(b.Me.blocks('read_email'), true); assert.equal(b.Me.blocks('web_search'), false); assert.match(b.More.local('what bills are due'), /did not sound like you/); assert.match(b.More.local('forget my voice'), /did not sound like you/);
  b.conv = null; assert.equal(b.Me.blocks('read_email'), false); assert.match(b.More.local('forget my voice'), /I forgot your voice/); assert.equal(b.set.me, undefined); assert.equal(b.Me.order('learn my lesson'), null); assert.match(b.More.local('Why do you need my voice?'), /not learned it yet/); assert.match(b.More.local('did you learn my voice'), /No, not yet/);
});
test('numbers, messages and calls', () => {
  const b = load(), say = t => b.More.local(t), d = t => { const x = b.People.direct(t); return x && [x.name, x.args.to, x.args.text ?? '', x.args.app ?? ''].join('|'); };
  assert.match(say("Mom's number is +1 469 555 0100"), /Saved: Mom, \+14695550100/); assert.match(say('save my brother Raj number +91 98480 22338'), /Saved: Brother Raj, \+919848022338/); assert.match(say("what is mom's number"), /\+14695550100/); assert.match(say("John's number is 123 456 78"), /country code/);
  assert.equal(d('Text Mom that I am late'), 'send_message|mom|I am late|messages'); assert.equal(d('send a WhatsApp message to Raj saying i will come at 7'), 'send_message|brother raj|I will come at 7|whatsapp'); assert.equal(d('message mom happy birthday'), 'send_message|mom|Happy birthday|whatsapp'); assert.equal(d('send mom a text saying hello'), 'send_message|mom|Hello|messages'); assert.equal(d('call mom'), 'call_person|mom||'); assert.equal(d('call dad'), 'call_person|dad||');
  for (const t of ['text me when you are done', 'call me Bhanu', 'call the police', 'message in a bottle', 'send a message to the team', 'what does text mining mean', 'send an email to mom', 'call me every morning at 8']) assert.equal(d(t), null, t);
  assert.match(say("forget mom's number"), /forgot/); assert.equal(b.set.people.mom, undefined);
});
test('smart home: which device and what to do', () => {
  const b = load(), p = t => { const x = b.Home.parse(t); return x && [x.action, x.device, x.value ?? ''].join('|'); }, names = t => b.Home.find(t).f.map(d => d.name).join(); assert.equal(b.Home.direct('turn on the kitchen light'), null); assert.match(b.More.local('turn on the kitchen light'), /No smart home is connected/);
  b.set.home = [['light.kitchen', 'Kitchen Light'], ['light.bed', 'Bedroom Lamp'], ['light.living', 'Living Room Light'], ['climate.home', 'Main Thermostat'], ['media_player.tv', 'Living Room TV'], ['cover.garage', 'Garage Door'], ['lock.front', 'Front Door'], ['switch.coffee', 'Coffee Machine'], ['fan.bed', 'Bedroom Fan']].map(([id, name]) => ({ id, name }));
  assert.equal(p('Turn on the kitchen light'), 'on|the kitchen light|'); assert.equal(names('the kitchen light'), 'Kitchen Light'); assert.equal(names('all lights'), 'Kitchen Light,Bedroom Lamp,Living Room Light'); assert.equal(names('living room light'), 'Living Room Light'); assert.equal(names('living room tv'), 'Living Room TV'); assert.equal(names('the coffee machine'), 'Coffee Machine'); assert.equal(names('the tv'), 'Living Room TV');
  assert.equal(p('switch the bedroom fan off'), 'off|the bedroom fan|'); assert.equal(p('lights off'), 'off|all lights|'); assert.equal(p('set the AC to 72'), 'temperature|the ac|72'); assert.equal(p('dim the living room light to 40%'), 'brightness|the living room light|40'); assert.equal(p('open the garage door'), 'open|the garage door|'); assert.equal(p('lock the front door'), 'lock|the front door|'); assert.equal(p('unlock the front door'), null); assert.equal(p('is the front door locked?'), 'state|the front door|'); assert.equal(p('which devices do you know'), 'list||'); assert.equal(p('is the kitchen light on?'), 'state|the kitchen light|'); assert.equal(p('turn off the porch light'), 'off|the porch light|');
  for (const t of ['turn off dark mode', 'turn off the computer', 'set the volume to 40', 'open notepad', 'turn on bluetooth', 'turn off the alarm', 'close the door please tell me a story', 'start a timer', 'is it on', 'set an alarm for 7']) assert.equal(p(t), null, t);
});
test('spending can be removed, and brought back', () => {
  const b = load(), say = t => b.More.local(t), fill = () => { b.set.spent = []; say('I spent 500 dollars on rent'); say('I spent 60 dollars on food'); say('I spent 40 dollars on food'); };
  fill(); assert.match(say('rmove the You spent $600 this month.'), /removed \$600 .*empty now/); assert.equal(b.set.spent.length, 0); assert.match(say('undo'), /\$600 is back/); assert.equal(b.set.spent.length, 3);
  assert.match(say('remove the 60 dollars for food'), /removed \$60 for food.*\$540/); assert.match(say('delete my last spending'), /removed \$40 for food/); assert.match(say('remove the spending on rent'), /removed \$500 for rent/); assert.match(say('clear my spending'), /no spending saved/);
  fill(); assert.match(say('delete all my expenses this month'), /removed \$600/); fill(); assert.match(say('remove the food spending'), /removed \$40 for food/); assert.match(say('remove $999'), /no spending of \$999/); assert.equal(load().More.local('delete the email about the expenses'), null);
});
test('interview times in another time zone are exact, and one interview saved twice is one', () => {
  const TZ = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Flight to Paris', 'DTSTART:20270101T174100Z', 'DTEND:20270102T193500Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Bluewave Initial Call - AU', 'DTSTART;TZID=Australia/Sydney:20270105T151500', 'DTEND;TZID=Australia/Sydney:20270105T154500', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:3', 'SUMMARY:Interview for Data Engineer\\, reference 1234', 'LOCATION:Microsoft Teams: UK', 'DTSTART:20270112T130000Z', 'DTEND:20270112T140000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:4', 'SUMMARY:Oakridge Books - Data Engineer final interview', 'DESCRIPTION:Final-stage interview\\, reference 1234.', 'DTSTART;TZID=Europe/London:20270112T130000', 'DTEND;TZID=Europe/London:20270112T140000', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:5', 'SUMMARY:Rent', 'DTSTART;VALUE=DATE:20270101', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const D = vm.runInNewContext(read('dates.js') + ';Dates', { Intl, Date, Math, More }), l = Cal.between(Cal.parse(ics), +new Date(2026, 11, 24), +new Date(2027, 2, 1)), pick = l.filter(e => D.match(e, 'interview')), t = D.answer(pick, 'Asia/Kolkata', 'interview', 'next month');
    assert.match(t, /2 interviews and calls next month/); assert.match(t, /Bluewave Initial Call - AU\*\*\n   Tuesday, January 5(?:, 2027)?, 9:45 AM to 10:15 AM, India time \(IST\)\n   That is Monday, January 4(?:, 2027)?, 11:15 PM to 11:45 PM, New York time/); assert.match(t, /Tuesday, January 12(?:, 2027)?, 6:30 PM to 7:30 PM, India time \(IST\)\n   That is Tuesday, January 12(?:, 2027)?, 8 AM to 9 AM, New York time/); assert.match(t, /same number, 1234/); assert.doesNotMatch(t, /Flight|Rent/); assert.doesNotMatch(t, /8 AM to 9 AM, India/);
    assert.match(D.answer(pick, '', 'interview', 'x'), /8 AM to 9 AM, New York time/); assert.match(D.lines(pick, 'Asia/Kolkata'), /6:30 PM to 7:30 PM, India time \(IST\) = Tuesday, January 12(?:, 2027)?, 8 AM/);
    // The owner's own words, typing mistakes included.
    const p = s => D.parse(s), a = p('check my calander of intervies \ni have a call next month \ntell me the date and tiuem in IST'); assert.deepEqual([a.what, a.zone], ['interview', 'Asia/Kolkata']); assert.equal(D.span1(a.text, new Date(2026, 11, 24)).slice(0, 2).map(x => x.getMonth()).join(), '0,1');
    D.keep({ l: pick, zone: 'Asia/Kolkata', what: 'interview', when: 'next month', t: Date.now() }); assert.equal(p('tell me the time and dates for there both').again, true); assert.equal(p('so tell me inditually therer time and date')?.what ?? p('so tell me inditually there time and date').again, true); assert.equal(p('how many intervies i have ??').what, 'interview'); assert.equal(p('IST means indian standard time').zone, 'Asia/Kolkata'); assert.equal(p('and in UK time?').zone, 'Europe/London'); assert.equal(p('tell me a joke'), null);
    // Asked by the owner on December 24: their own time zone, and two countries at once.
    for (const [q, x, y] of [['whats the time in there timing', 'Sydney', 'UK'], ['in Australia dn UK', 'Sydney', 'UK'], ['and in their local time', 'Sydney', 'UK']]) { const k = p(q); assert.equal(k?.again, true, q); const r = D.answer(pick, k.zone, 'interview', 'next month'); assert.match(r, /Tuesday, January 5(?:, 2027)?, 3:15 PM to 3:45 PM, Sydney time/, q); assert.match(r, /Tuesday, January 12(?:, 2027)?, 1 PM to 2 PM, UK time/, q); assert.doesNotMatch(r, /India/, q); }
    assert.equal(p('what are there time in IST').zone, 'Asia/Kolkata'); assert.equal(p('in india and uk').zone.length, 2); assert.equal(p('tell me the time and dates for there both').zone, 'Asia/Kolkata');
    D.keep(null); for (const s of ['when is my next interview', 'do i have any interviews this week', 'what meetings do i have tomorrow', 'show my upcoming interviews in india time', 'when is my interview with Oakridge']) assert.ok(p(s), s);
    for (const s of ['help me prepare for my interview', 'give me interview questions', 'call mom', 'what is an interview', 'add an interview tomorrow at 5', 'how do i pass an interview', 'remind me about my meeting', 'what did he say in the interview with Obama', 'tell me in IST']) assert.equal(p(s), null, s);
    const w = new Date('2026-12-24T12:00:00Z'), c = s => D.convert(s, w); assert.equal(c('what is 8 AM EST in IST?'), '8 AM New York time is 6:30 PM India time (IST).'); assert.equal(c('convert 3:30 pm to India time'), '3:30 PM New York time is 2 AM India time (IST), the next day.'); assert.equal(c('what time is 9 am ist in est'), '9 AM India time (IST) is 10:30 PM New York time, the day before.'); assert.equal(c('8pm london time in new york'), '8 PM UK time is 3 PM New York time.'); assert.equal(c('what is 5 pm in Tokyo time'), '5 PM New York time is 7 AM Japan time, the next day.'); assert.equal(D.convert('what is 8 AM EST in IST', new Date('2026-07-01T12:00:00Z')), '8 AM New York time is 5:30 PM India time (IST).');
    for (const s of ['what is 5 in roman numbers', 'what is 5:30 in minutes', 'remind me at 8 am in IST', 'what is 3 pm', 'convert 5 miles to km', 'what is 7 am weather in Dallas', 'what is on tv at 8 pm in the evening']) assert.equal(c(s), null, s);
    for (const [s, z] of [['in IST', 'Asia/Kolkata'], ['in Indian time', 'Asia/Kolkata'], ['to EST', 'America/New_York'], ['in London time', 'Europe/London'], ['eastern time', 'America/New_York'], ['what is the best way', ''], ['is it art', '']]) assert.equal(D.zoneOf(s), z, s);
  } finally { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; }
});
test('versions are shown as 1.10, 1.11 and so on', () => { const v = load().More.ver; assert.equal([240, 241, 242, 250, 331].map(v).join(), '1.09,1.10,1.11,1.19,2.00'); });
test('everyday questions with one right answer', () => {
  const b = load(); vm.runInContext('globalThis.crypto = { getRandomValues: a => { a[0] = 3; return a; } }', b); const say = t => b.More.local(t);
  for (const [t, w] of [['how much is 5 miles in km', '5 miles is 8.047 kilometers.'], ['70 fahrenheit in celsius', '70 degrees Fahrenheit is 21.1 degrees Celsius.'], ['convert 10 kg to pounds', '10 kilograms is 22.05 pounds.'], ['how many cm in 6 feet', '6 feet is 182.9 centimeters.'], ['how many inches are in a foot', '1 foot is 12 inches.'], ['square root of 144', '12.'], ['split 90 dollars by 3 people', 'Each one: 30.'], ['time difference between india and new york', /^India is (?:10 hours and 30|9 hours and 30) minutes ahead of New York\.$/], ['what day is christmas', /^Christmas is on \w+, December 25/], ['what is a 20% tip on $50', 'The tip is 10.00. Together 60.00.'], ['flip a coin', /^(?:Heads|Tails)\.$/], ['pick a number between 1 and 10', /^\d+\.$/], ['my name is Bhanu Vejendla', /Bhanu Vejendla/], ["what's my name", 'Your name is Bhanu Vejendla.'], ['i live in Dallas, Texas', /Dallas, Texas/]]) { const r = say(t); w instanceof RegExp ? assert.match(r || '', w, t) : assert.equal(r, w, t); }
  assert.equal(b.set.town, 'Dallas, Texas'); assert.match(say("my mom's birthday is on march 5"), /Mom's birthday is on March 5/); assert.match(say("when is mom's birthday"), /Mom's birthday is .*March 5/); assert.equal(b.set.tasks.filter(t => /birthday/.test(t.text)).length, 2); assert.match(say('what bills are due'), /Mom's birthday/);
  say('add milk, eggs and bread to my list'); b.set.tasks = b.set.tasks.filter(t => t.bill || /^(?:Milk|Eggs|Bread)$/.test(t.text)); assert.match(say('remove milk from my list'), /removed "Milk"/i); assert.match(say('remind me next friday at 4 to call'), /at 4 PM: Call/);
  const d = t => { const x = b.Handy.direct(t); return x && x.name + '|' + Object.values(x.args).join(','); }; assert.equal(d('convert 100 dollars to rupees'), 'exchange|100,USD,INR'); assert.equal(d('how much is 2 lakh rupees in dollars'), 'exchange|200000,INR,USD'); assert.equal(d('how much battery do i have'), 'battery|'); assert.equal(d('open my downloads folder'), 'open_file|Downloads'); assert.equal(d('will it rain tomorrow'), 'weather_now|,tomorrow'); assert.equal(d('close chrome'), 'window_do|close,chrome'); assert.equal(d('minimize the word window'), 'window_do|minimize,word'); assert.equal(d('how much space is left on my pc'), 'space|'); assert.match(d('cancel my meeting tomorrow'), /^cannot/); assert.match(d('empty the recycle bin'), /^cannot/); for (const t of ['close it', 'close the door', 'close the garage', 'close this chat', 'hide my face in the photo please now', 'close the tab']) assert.equal(d(t), null, t);
  for (const t of ['call me back later', 'call me at 5', 'my name is on the list', 'i live in a big house', 'pick up the kids', 'what is 5 in roman numbers', 'how are you', 'convert this pdf to word', 'when is the birthday party', 'choose a good book for me', 'how long is the movie', 'who am i talking to', 'what day is it', 'how many calories in an egg']) assert.equal(b.Handy.order(t), null, t + ' => ' + b.Handy.order(t));
});
test('what is new, in the words that people really use', () => {
  const box = { More: { release: () => 241, mine: () => '1.10' } }, N = vm.runInNewContext(read('news.js') + ';News', box); assert.match(N.words(), /^I am version 1\.10\. This is new:\n\n- .+\n- .+/); assert.ok(N.words().length > 200); assert.doesNotMatch(N.words(), /172 everyday/); assert.ok(N.LIST.every(([n, t], i, l) => n >= 200 && t.length && (!i || n < l[i - 1][0]))); assert.match(N.can(), /Reminders/);
  const code = read('more.js').replace(/\nAct\.begin\(\)[\s\S]*$/, '\nglobalThis.More = More;').replace('let mine=0,newest=0;', 'let mine=241,newest=241;'), b = load(); b.News = { words: () => 'NEWS', can: () => 'CAN' }; vm.runInContext('{' + code + '}', b);
  for (const t of ["What's the new update?", 'What is the current update? Why is it one point one zero What will be updated?', 'I am asking you what is the current update, what did they update you?', 'what is new', 'what did they change in you', 'tell me the latest update', 'what was fixed']) assert.match(b.More.local(t) || '', /NEWS/, t);
  for (const t of ['Yeah, what are the features?', 'what can you do', 'What can you do for me?', 'how can you help me', 'list your features']) assert.equal(b.More.local(t), 'CAN', t); assert.match(b.More.local('why is your version 1.10?'), /started fresh/);
  for (const t of ['what are the features of the new iPhone', 'what is the latest update on the war', 'what can you do with flour and eggs', 'what are the features of Python', 'why is one plus one two', 'what is the update on my project']) assert.equal(b.More.local(t), null, t);
});

test('an AI that asks back what it can find out itself is noticed',()=>{
  for(const t of ['I can check that for you. What is the date of "yesterday"?','I can check your documents for that. What words should I look for to find your car insurance policy number?'])assert.ok(Act.stalled(t),t);
  for(const t of ['What is your mom\'s email address?','Which one should I delete?','I can make a cake recipe. How many people will eat?','The date of the meeting is January 5. Should I add it?','The capital of France is Paris.'])assert.ok(!Act.stalled(t),t);
  const ask='I can create a Word document for you. To do that, I need to know what you would like the packing list to include.';
  assert.ok(Act.stalled(ask,'make a word document with a short packing list for Goa'));assert.ok(!Act.stalled(ask,'make a word document'));
});

test('weather finds the town by itself when no town is saved', async () => {
  const box = load(); box.set = { tasks: [], notes: [] }; const calls = [];
  box.fetch = async (url, opts) => {
    url = String(url); calls.push(url);
    if (url.includes('get.geojs.io')) return { ok: true, json: async () => ({ city: 'Dallas', region: 'Texas', country: 'United States', country_code: 'US', latitude: '32.78', longitude: '-96.8' }) };
    if (url.includes('api.open-meteo.com')) return { ok: true, json: async () => ({ current: { temperature_2m: 61, apparent_temperature: 59, weather_code: 0, wind_speed_10m: 5 }, daily: { time: ['2027-01-01'], weather_code: [0], temperature_2m_max: [70], temperature_2m_min: [50], precipitation_probability_max: [10] } }) };
    throw Error('unexpected ' + url);
  };
  const r = await box.More.weather('', undefined);
  assert.match(r.text, /^Weather for Dallas, Texas/);
  assert.match(r.text, /^Now: 61 F/m);
  assert.equal(box.set.town, 'Dallas, Texas');
  assert.ok(/latitude=32\.78/.test(calls.join(' ')));
  assert.equal(box.More.local('where do i live'), 'You live in Dallas, Texas.');
});

test('weather geocodes a town with a state, or its first part', async () => {
  const box = load(); box.set = { tasks: [], notes: [], town: 'Dallas, Texas' }; const names = [];
  box.fetch = async url => {
    url = String(url);
    if (url.includes('geocoding-api')) {
      const n = decodeURIComponent((/name=([^&]+)/.exec(url) || [])[1] || ''); names.push(n);
      if (n === 'Dallas, Texas') return { ok: true, json: async () => ({ results: [] }) };
      return { ok: true, json: async () => ({ results: [{ name: 'Dallas', admin1: 'Texas', country: 'United States', country_code: 'US', latitude: 32.78, longitude: -96.8 }] }) };
    }
    if (url.includes('api.open-meteo.com')) return { ok: true, json: async () => ({ current: { temperature_2m: 61, apparent_temperature: 59, weather_code: 0, wind_speed_10m: 5 }, daily: { time: ['2027-01-01'], weather_code: [0], temperature_2m_max: [70], temperature_2m_min: [50], precipitation_probability_max: [10] } }) };
    throw Error('unexpected ' + url);
  };
  const r = await box.More.weather('Dallas, Texas', undefined);
  assert.deepEqual(names, ['Dallas, Texas', 'Dallas']);
  assert.match(r.text, /^Weather for Dallas, Texas, United States/);
  assert.ok(!box.set.loc, 'a named town does not need the internet address');
});

test('an unknown place for the weather does not use the owner location', async () => {
  const box = load(); box.set = { tasks: [], notes: [] }; const calls = [];
  box.fetch = async url => { url = String(url); calls.push(url); if (url.includes('geocoding-api')) return { ok: true, json: async () => ({ results: [] }) }; throw Error('unexpected ' + url); };
  await assert.rejects(() => box.More.weather('Nowhereville', undefined), /no place/);
  assert.ok(!calls.some(u => /geojs|ipinfo|open-meteo\.com\/v1\/forecast/.test(u)));
});

test('the weather tool works without a named place', () => {
  const act = read('act.js');
  assert.ok(!/get_weather:\s*\{[\s\S]{0,320}?must:\s*\[\s*'place'\s*\]/.test(act));
  assert.match(act, /More\.weather\(asked, sig\)/);
  assert.match(read('life.js'), /More\.weather\(p, sig\)/);
  assert.match(read('morning.js'), /More\.weather\(set\.town \|\| '', stop\)/);
  assert.match(read('app.js'), /call get_weather with place empty/);
});
