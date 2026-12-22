import test from 'node:test';
import assert from 'node:assert/strict';
import { Ledger } from '../src/ledger.js';

const people = ['priya', 'arjun', 'meera', 'dev'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
const H = 3_600_000;
const eve = Date.parse('2026-12-24T19:00:00+05:30');
const t0 = Date.parse('2026-12-20T10:00:00+05:30');
const make = () => new Ledger({ people, eventAt: eve, eventName: 'Christmas Eve' });

test('the first person to say it has dibs; the second is told, not doubled', () => {
  const l = make();
  l.dibs('priya', { title: 'book the table at Kebab Corner' }, t0);
  const r = l.dibs('arjun', { title: 'book the table at Kebab Corner' }, t0 + H);
  assert.equal(l.tasks.length, 1);
  assert.equal(l.tasks[0].owner, 'priya');
  assert.match(r.text, /Priya already has dibs/);
});

test('naming someone else only asks them; the task stays open', () => {
  const l = make();
  const r = l.suggest('arjun', { title: 'collect Nani from the station', person: 'Dev' }, t0);
  assert.equal(l.tasks[0].state, 'open');
  assert.equal(l.tasks[0].owner, null);
  assert.deepEqual(l.take().map((m) => m.to), ['dev']);
  assert.match(r.text, /Until Dev says yes/);
  l.dibs('dev', { task: 1 }, t0 + H);
  assert.equal(l.tasks[0].owner, 'dev');
});

test('maybe does not take it', () => {
  const l = make();
  l.dibs('meera', { title: 'cake', sure: false }, t0);
  assert.equal(l.tasks[0].state, 'open');
  assert.deepEqual(l.tasks[0].maybe, ['meera']);
});

test('handing back reopens it and tells the group', () => {
  const l = make();
  l.dibs('dev', { title: 'collect Nani' }, t0);
  l.take();
  l.cant('dev', { task: 1 }, t0 + H);
  assert.equal(l.tasks[0].state, 'open');
  assert.equal(l.take()[0].to, 'group');
});

test('reminders come from the clock, once each', () => {
  const l = make();
  l.dibs('priya', { title: 'book the table' }, t0);
  l.need('arjun', { title: 'buy crackers' }, t0);
  l.take();
  l.tick(eve - 47 * H); const a = l.take();
  assert.ok(a.some((m) => m.to === 'priya' && /Quick check/.test(m.text)));
  l.tick(eve - 46 * H); assert.ok(!l.take().some((m) => m.to === 'priya'));
  l.tick(eve - 30 * H); const b = l.take();
  assert.ok(b.some((m) => m.to === 'group' && /Nobody has dibs on #2/.test(m.text)));
  l.done('priya', { task: 1, detail: 'ref KC-2231' }, eve - 25 * H);
  l.tick(eve - 19 * H); assert.ok(!l.take().some((m) => m.to === 'priya'));
});

test('done by someone else releases the person who had dibs', () => {
  const l = make();
  l.dibs('priya', { title: 'buy the cake' }, t0);
  l.take();
  l.done('arjun', { task: 1, detail: 'picked it up' }, t0 + H);
  assert.equal(l.tasks[0].doneBy, 'arjun');
  assert.equal(l.take()[0].to, 'priya');
});

test('the board puts unsorted things first', () => {
  const l = make();
  l.dibs('priya', { title: 'book the table' }, t0);
  l.need('arjun', { title: 'collect Nani' }, t0);
  l.done('priya', { task: 1 }, t0);
  assert.match(l.board(t0).split('\n')[0], /^❗ #2 collect Nani/);
});

test('taking a job late does not bring an instant nudge, but the last one still comes', () => {
  const l = make();
  l.need('arjun', { title: 'get the cake' }, t0);
  l.take();
  l.dibs('kabir', { task: 1 }, eve - 30 * H);
  l.tick(eve - 30 * H); assert.ok(!l.take().some((m) => m.to === 'kabir'));
  l.tick(eve - 19 * H); assert.ok(l.take().some((m) => m.to === 'kabir'));
});

test('"I will" followed at once by done is not taken as done', () => {
  const l = make();
  l.dibs('priya', { title: 'book the table' }, t0);
  assert.equal(l.done('priya', { task: 1 }, t0 + 5000).ok, false);
  assert.equal(l.done('priya', { task: 1 }, t0 + 3600_000).ok, true);
});
