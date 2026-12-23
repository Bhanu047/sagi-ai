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
  vm.createContext(box);
  const code = read('more.js').replace(/\nAct\.begin\(\)[\s\S]*$/, '\nglobalThis.More = More;');
  vm.runInContext(code, box);
  return box;
}
const { More } = load();
const now = new Date(2026, 11, 23, 10, 30); // a Wednesday morning
const at = text => { const d = More.when(text, now).at; return d && [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join(' '); };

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
test('a list item can be added and checked off', () => {
  const box = load();
  box.More.local('Add eggs and bread to my list');
  assert.match(box.More.local("what's on my list?"), /Eggs and bread/);
  box.More.local('mark bread as done');
  assert.equal(box.set.tasks[0].done, true);
});
test('Sagi names its creator', () => {
  for (const t of ['who created you?', 'Who is the creator of Sagi AI?', 'who made you', 'who is the create of sagi AI', 'who is your creator', 'Hey Sagi, who built you?', "who's your owner", 'who developed sagi', 'who is the owner of this app?', 'Who are you made by?']) assert.match(More.local(t) || '', /created by Bhanu Vejendla/, t);
  for (const t of ['who created Python?', 'who made the iPhone', 'who is the owner of Tesla?', 'who made you a manager in the story']) assert.equal(More.local(t), null, t);
});
test('ordinary messages go to the AI', () => {
  for (const t of ['Write a list of birds', 'remind me what we said about Python?', 'add 5 and 6']) assert.equal(More.local(t), null, t);
});

const goodbye = vm.runInNewContext(read('app.js').match(/text\.replace\((\/\^\(good \?\)\?.*?\/i),/)[1]);
test('misheard goodbyes still end a conversation', () => {
  for (const t of ['Bye Sagi.', 'by Saag', 'Baisagi', 'Bye, Saaghee']) assert.match(t, goodbye, t);
  for (const t of ['Buy sugar', 'Buy Sagar a gift']) assert.doesNotMatch(t, goodbye, t);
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
test('ordinary talk does not wake Sagi', () => {
  for (const t of ['Hey Sally, come here.', 'Hey Siri.', 'Say it again.', 'The socks are soggy.', 'Hey, sorry about that.', 'Hey Sandy.', 'He said he is sorry.', 'Okay, thank you.', 'He saw the dog', 'Hi, so good to see you', 'I saw you.', 'Hello, some guy called']) assert.equal(Wake.called(t), null, t);
});
test('an AI that says it cannot go online is noticed', () => {
  for (const t of ["I cannot search the live internet. My training data ends before today, and I don't have access to real-time websites or news.", 'I do not have access to real-time information.', "I can't browse the web."]) assert.ok(Act.gaveUp(t), t);
  for (const t of ['The capital of France is Paris.', 'You cannot check in online after 5.', 'I could not find that file.', 'You can search the web for more.']) assert.ok(!Act.gaveUp(t), t);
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
