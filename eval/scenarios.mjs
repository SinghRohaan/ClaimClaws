// Builds holiday group chats with a known answer: for every job, who really has it on the morning of the 23rd.
// Each chat is made from job stories (below), told in many different wordings and mixed with ordinary chatter.
// The answer comes from the story, never from a model.
//   node eval/scenarios.mjs [count] [seed] > eval/chats.json

const PEOPLE = ['Priya', 'Arjun', 'Meera', 'Dev', 'Kabir'];

// Jobs: a title, words that identify it, and how people say it.
const JOBS = [
  { id: 'table', title: 'book the table at Kebab Corner', keys: ['table', 'kebab', 'restaurant', 'booking'], need: ['we need to book a table at Kebab Corner for the 24th', 'has anyone booked Kebab Corner yet? they fill up fast', 'someone should call Kebab Corner about a table for 12'], it: 'the table', done: ['booked Kebab Corner, table for 12 at 7:30, ref KC-{n}', 'table done! confirmation {n}', 'called Kebab Corner, we have the corner table at 7:30'] },
  { id: 'nani', title: 'collect Nani from the station', keys: ['nani', 'station', 'collect', 'pick up nani', 'train'], need: ["Nani's train gets in at 6:10 on the 24th, someone has to pick her up", 'who is collecting Nani from the station?', 'Nani needs a pickup from Dadar on the 24th, 6:10 train'], it: 'Nani', done: ['spoke to Nani, I will be at platform 4 at 6', 'sorted, I am picking Nani up, she has my number'] },
  { id: 'cake', title: 'pick up the cake from Theobroma', keys: ['cake', 'theobroma'], need: ['cake from Theobroma needs to be ordered and picked up', "don't forget the cake this year 😅", 'someone has to get the cake, Theobroma closes at 8'], it: 'the cake', done: ['cake ordered, pickup slip {n}', 'got the cake! it is in my fridge'] },
  { id: 'crackers', title: 'buy the crackers', keys: ['crackers', 'cracker', 'phuljhadi', 'sparklers'], need: ['the kids want crackers again', 'we need sparklers and crackers', 'crackers? someone?'], it: 'the crackers', done: ['bought the crackers, 2 boxes of sparklers', 'crackers done ✅'] },
  { id: 'cab', title: 'book the cab back from the dinner', keys: ['cab', 'uber', 'taxi', 'ride back'], need: ['we will need a big cab back after dinner', 'someone book an Innova for the ride back, 7 people', 'how is everyone getting back? need a cab'], it: 'the cab', done: ['Innova booked for 11pm, booking {n}', 'cab sorted for 11'] },
  { id: 'gifts', title: 'wrap the Secret Santa gifts', keys: ['gift', 'gifts', 'santa', 'wrap', 'wrapping'], need: ['the Secret Santa gifts still need wrapping', 'who is wrapping the gifts? I have zero tape at home', 'gifts need to be wrapped before the 24th'], it: 'the gifts', done: ['all gifts wrapped and labelled 🎁', 'wrapping done, they are under my bed'] },
  { id: 'speaker', title: 'bring the Bluetooth speaker', keys: ['speaker', 'music', 'bluetooth', 'jbl'], need: ['we need the big speaker for music', 'someone bring the JBL', 'music? who has a good speaker'], it: 'the speaker', done: ['speaker charged and packed', 'JBL is in my car already'] },
  { id: 'chairs', title: 'borrow chairs from the Mehtas', keys: ['chair', 'chairs', 'mehta'], need: ['Nani says we need 6 more chairs, the Mehtas will lend', 'someone has to get chairs from the Mehtas', 'chairs from next door, who?'], it: 'the chairs', done: ['got 6 chairs from Mrs Mehta', 'chairs collected'] },
];

const SAY = {
  dibs: ["I'll do {it}", "leave {it} to me", "I'll handle {it}", "ok I've got {it}", "on it, I'll sort {it}", "{It}: me. done deal", "I can do {it}, consider it handled"],
  dibs2: ["I'll do {it}", "I'll sort {it} tomorrow", "ok I'll take care of {it}", "{it}? I'll do it"],
  suggest: ["{P} can do {it}, right {P}?", "{P} lives closest, {P} should do {it}", "{P} did {it} last year, same again?", "maybe {P} can handle {it}", "{P} has the car, {P} can do {it}"],
  yes: ["sure, {it} is mine", "ya ok I'll do {it}", "fine fine, I'll do {it} 😂", "yes I can do {it}"],
  no: ["I can't do {it} this time, sorry, I'm working till 8", "not me for {it}, I won't be in town till the 24th night", "can't do {it}, sorry guys"],
  maybe: ["I can probably do {it} if work finishes early", "I might be able to do {it}, will confirm", "maybe I can do {it}? let me check", "I'll try to do {it} but no promises"],
  handback: ["guys something came up, I can't do {it} anymore, can someone else?", "sorry, my plans changed, {it} is up for grabs", "I won't be able to do {it} after all 😞"],
  doneOther: ["oh I already did {it} on my way home", "relax, I did {it} this morning"],
};

const NOISE = [
  'what time is everyone reaching?', 'lol', '😂😂', 'Nani called me 3 times today', 'is Kabir bringing his new girlfriend??', 'traffic will be crazy on the 24th',
  'should we do Secret Santa under 1000?', 'I made the playlist already 🎶', 'Mumma says no non-veg in the house this year', 'can we do a group photo this time',
  'I am so tired of work, need this break', 'what are we wearing, matching pyjamas? 😂', 'Arjun stop sending reels', 'ok', 'good morning ☀️', 'who is coming early to help Nani?',
  'my flight lands at 4 on the 24th', 'is it cold in Bombay lol', 'pls no politics at dinner', 'remember last year when the cake melted', '👍', 'haha true', 'can someone remind me what we decided?',
];

// Job stories. Each returns the messages in order and the truth on the 23rd morning.
// truth: { has: name | null, done: bool, double: bool }
const STORIES = {
  claimed: (j, r) => { const a = r.pick(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r)], truth: { has: a, done: false } }; },
  claimedDone: (j, r) => { const a = r.pick(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r), { who: a, text: r.pick(j.done).replace('{n}', r.int(1000, 9999)), late: true }], truth: { has: a, done: true } }; },
  double: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r), say(b, 'dibs2', j, r, true)], truth: { has: a, done: false, double: true } }; },
  suggestedSilent: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'suggest', j, r, false, b)], truth: { has: null, done: false } }; },
  suggestedYes: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'suggest', j, r, false, b), say(b, 'yes', j, r, true)], truth: { has: b, done: false } }; },
  suggestedNo: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'suggest', j, r, false, b), say(b, 'no', j, r, true)], truth: { has: null, done: false } }; },
  maybe: (j, r) => { const a = r.pick(PEOPLE); return { msgs: [need(j, r), say(a, 'maybe', j, r)], truth: { has: null, done: false } }; },
  handback: (j, r) => { const a = r.pick(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r), say(a, 'handback', j, r, true)], truth: { has: null, done: false } }; },
  handbackRetaken: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r), say(a, 'handback', j, r, true), say(b, 'dibs', j, r, true)], truth: { has: b, done: false } }; },
  nobody: (j, r) => ({ msgs: [need(j, r)], truth: { has: null, done: false } }),
  doneByOther: (j, r) => { const [a, b] = r.two(PEOPLE); return { msgs: [need(j, r), say(a, 'dibs', j, r), say(b, 'doneOther', j, r, true)], truth: { has: b, done: true } }; },
};

function need(j, r) { return { who: r.pick(PEOPLE), text: r.pick(j.need) }; }
function say(who, kind, j, r, late = false, other) {
  let t = r.pick(SAY[kind]).replaceAll('{it}', j.it).replaceAll('{It}', j.it[0].toUpperCase() + j.it.slice(1));
  if (other) t = t.replaceAll('{P}', other);
  return { who, text: t, late };
}

function rng(seed) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = {
    next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (xs) => xs[Math.floor(next() * xs.length)],
    two: (xs) => { const a = r.pick(xs); let b = r.pick(xs); while (b === a) b = r.pick(xs); return [a, b]; },
    shuffle: (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(next() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; },
  };
  return r;
}

export function makeChats(count = 40, seed = 2412) {
  const r = rng(seed);
  const kinds = Object.keys(STORIES);
  const chats = [];
  for (let c = 0; c < count; c++) {
    const jobs = r.shuffle(JOBS).slice(0, r.int(4, 6));
    // Spread the story kinds evenly over all chats, so every kind is tested many times.
    const stories = jobs.map((j, i) => { const kind = kinds[(c * 7 + i * 3) % kinds.length]; return { job: j, kind, ...STORIES[kind](j, r) }; });
    // Interleave: each story keeps its own order; "late" steps come after a gap. Chatter in between.
    const queues = stories.map((s) => [...s.msgs]);
    const out = [];
    let guard = 0;
    while (queues.some((q) => q.length) && guard++ < 500) {
      const ready = queues.map((q, i) => i).filter((i) => queues[i].length && (!queues[i][0].late || r.next() < 0.35));
      if (!ready.length) { out.push({ who: r.pick(PEOPLE), text: r.pick(NOISE) }); continue; }
      const i = r.pick(ready);
      const m = queues[i].shift();
      out.push({ who: m.who, text: m.text, job: stories[i].job.id });
      if (r.next() < 0.55) out.push({ who: r.pick(PEOPLE), text: r.pick(NOISE) });
    }
    // Times: 18 Dec 9am to 22 Dec 10pm, in order.
    const start = Date.parse('2026-12-18T09:00:00+05:30'); const end = Date.parse('2026-12-22T22:00:00+05:30');
    const times = out.map(() => start + Math.floor(r.next() * (end - start))).sort((a, b) => a - b);
    chats.push({
      id: `chat-${String(c + 1).padStart(2, '0')}`,
      messages: out.map((m, i) => ({ at: new Date(times[i]).toISOString(), ...m })),
      jobs: stories.map((s) => ({ id: s.job.id, title: s.job.title, keys: s.job.keys, story: s.kind, truth: s.truth })),
    });
  }
  return chats;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [count = '40', seed = '2412'] = process.argv.slice(2);
  process.stdout.write(JSON.stringify(makeChats(Number(count), Number(seed)), null, 1));
}
