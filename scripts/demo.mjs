// Plays the demo week in the pretend Telegram, waiting for Claim Claws after each message, and records it.
//   node scripts/demo.mjs [out folder]        (needs the sim and a Claim Claws gateway running)
// Recording needs Playwright. Without it, the script still plays the week.
const SIM = process.env.SIM ?? 'http://127.0.0.1:18960';
const out = process.argv[2] ?? 'demo';
const post = (path, body) => fetch(`${SIM}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const log = async () => (await (await fetch(`${SIM}/api/log`)).json()).log;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDibs(after, { count = 1, timeout = 45_000, settle = 2500 } = {}) {
  const t0 = Date.now();
  for (;;) {
    const got = (await log()).filter((m) => m.from === 'dibs' && m.n > after);
    if (got.length >= count) { await sleep(settle); return got; }
    if (Date.now() - t0 > timeout) return got;
    await sleep(500);
  }
}
const lastN = async () => Math.max(0, ...(await log()).map((m) => m.n));
// Cues: seconds since recording started, for editing the footage later. NOCAPTION=1 records without captions.
const cues = []; let t0 = Date.now();
const cue = (kind, text) => cues.push({ t: +((Date.now() - t0) / 1000).toFixed(2), kind, text });
const caption = (text) => { cue('caption', text); return process.env.NOCAPTION ? Promise.resolve() : post('/api/caption', { text }); };
async function say(from, text, { where = 'group', expect = 1, pause = 1500 } = {}) {
  const before = await lastN();
  cue('say', `${from}${where === 'dm' ? ' (private)' : ''}: ${text}`);
  await post('/api/say', { from, where, text });
  const got = expect ? await waitForDibs(before, { count: expect }) : (await sleep(9000), []);
  await sleep(pause);
  return got;
}
async function clock(iso, wait = 6000) { cue('clock', iso); await post('/api/clock', { now: iso }); await sleep(wait); }

const SCRIPT = async () => {
  await clock('2026-12-18T20:10:00+05:30', 1500);
  await caption('Five cousins plan Christmas Eve dinner at Grandma’s. Claim Claws 🦞 is in their Telegram group, through OpenClaw.');
  await sleep(4000);
  await say('arjun', "Grandma's train gets in at 6:10 on the 24th, someone has to pick her up", { expect: 0 });
  await caption('Claim Claws quietly puts every job on the list. Nobody has it yet.');
  await sleep(3000);
  await say('priya', "I'll book Kebab Corner for 12");
  await caption('“I’ll book it” from Emma: Emma has dibs.');
  await say('meera', "I'll book the table too, I know the owner");
  await caption('A second “I’ll do it” is told who already has it, instead of two bookings (or none).');
  await sleep(2500);
  await say('kabir', 'Ben can pick up Grandma, he has the car', { expect: 2 });
  await caption('Naming someone else doesn’t make it theirs. Claim Claws asks Ben privately; the job stays open.');
  await sleep(2500);
  await say('meera', 'someone should get the cake from Rosie’s Bakery, they close at 8', { expect: 0 });
  await say('kabir', 'I can probably get the cake if work finishes early', { expect: 0 });
  await caption('“Probably” is not a yes. The cake stays open.');
  await sleep(3500);

  await caption('Next morning. Ben never answered.');
  await clock('2026-12-19T09:05:00+05:30', 9000);
  await caption('Claim Claws asks Ben again, and posts one short morning note while anything is unsorted.');
  await sleep(4000);
  await say('dev', 'sorry was asleep 😅 yes I’ll get Grandma', { where: 'dm', expect: 1 });
  await caption('Ben says yes in private. Now Ben has dibs, and the group can see it.');
  await sleep(3000);

  await caption('Tuesday evening. Plans change.');
  await clock('2026-12-22T19:30:00+05:30', 3000);
  await say('priya', "guys something came up, I can't do the table anymore 😞", { expect: 1 });
  await caption('Handing a job back tells the group it is open again, with the deadline.');
  await say('arjun', "dibs, I'll call them tonight");
  await sleep(1500);

  await caption('Wednesday morning: 34 hours to go.');
  await clock('2026-12-23T09:00:00+05:30', 9000);
  await caption('Reminders come from the clock, not from someone remembering to ask: the group hears the cake is still nobody’s.');
  await sleep(5000);
  await say('kabir', "ok fine I'll get the cake 🎂");
  await sleep(1500);

  await caption('Wednesday night: 20 hours before dinner.');
  await clock('2026-12-23T23:05:00+05:30', 8000);
  await caption('Tom gets a private last call about the table.');
  await sleep(4500);
  await say('arjun', 'booked! Kebab Corner 7:30, table for 12, ref KC-4471');
  await caption('Done, with the booking reference kept, so nobody books it again.');
  await sleep(3000);
  await say('meera', "what's still left?", { expect: 1 });
  await caption('Every job has exactly one person who said yes. Nothing fell through the gaps.');
  await sleep(6000);
};

let browser; let ctx;
try {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
  browser = await chromium.launch();
  ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: out, size: { width: 1920, height: 1080 } } });
  const page = await ctx.newPage();
  t0 = Date.now();
  await page.goto(`${SIM}/?video`);
  await sleep(2000);
} catch (err) { console.log(`not recording: ${err.message}`); }
await SCRIPT();
cue('end', '');
if (ctx) { await ctx.close(); await browser.close(); console.log(`video saved in ${out}/`); }
const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync(out, { recursive: true }); writeFileSync(`${out}/cues.json`, JSON.stringify(cues, null, 1));
