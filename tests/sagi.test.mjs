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
  const code = read('more.js').replace(/\nMore\.start\(\)[\s\S]*$/, '\nglobalThis.More = More;');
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
test('ordinary messages go to the AI', () => {
  for (const t of ['Write a list of birds', 'remind me what we said about Python?', 'add 5 and 6']) assert.equal(More.local(t), null, t);
});

const goodbye = vm.runInNewContext(read('app.js').match(/text\.replace\((\/\^\(good \?\)\?.*?\/i),/)[1]);
test('misheard goodbyes still end a conversation', () => {
  for (const t of ['Bye Sagi.', 'by Saag', 'Baisagi', 'Bye, Saaghee']) assert.match(t, goodbye, t);
  for (const t of ['Buy sugar', 'Buy Sagar a gift']) assert.doesNotMatch(t, goodbye, t);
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
