// Runs the test chats through two agents and saves every answer.
//
//   dibs   reads the chat one message at a time, as it would in the group, and calls the same six tools
//          as the plugin (src/tools.js) against the same rules (src/ledger.js). Its answer is its list.
//   plain  is the usual way: an assistant that is shown the whole chat on the morning of the 23rd
//          and asked who has each job. It is even given the list of jobs, which Dibs is not.
//
//   node eval/run.mjs <dibs|plain> <model> [runs] [chats.json] [concurrency]
// Talks to any OpenAI-compatible endpoint: EVAL_BASE_URL (default Requesty) and REQUESTY_API_KEY.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Ledger } from '../src/ledger.js';
import { INSTRUCTIONS } from '../src/prompt.js';
import { toolSpecs, runTool, systemPrompt } from '../src/tools.js';

const [mode = 'dibs', model = 'gemini-3.8-flash', runs = '1', file = new URL('./chats.json', import.meta.url).pathname, conc = '8'] = process.argv.slice(2);
const BASE = process.env.EVAL_BASE_URL ?? 'https://router.requesty.ai/v1';
const KEY = process.env.REQUESTY_API_KEY ?? 'set-by-proxy';
const chats = JSON.parse(readFileSync(file, 'utf8'));
const ASK_AT = Date.parse('2026-12-23T09:00:00+05:30');
const EVENT_AT = Date.parse('2026-12-24T19:00:00+05:30');
const people = ['Priya', 'Arjun', 'Meera', 'Dev', 'Kabir'].map((name) => ({ id: name.toLowerCase(), name }));
const TZ = 'Asia/Kolkata';
const hm = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
let calls = 0; let tokensIn = 0; let tokensOut = 0;

// Free tiers allow a few requests a minute: space them out (EVAL_RPM, default 14).
const gap = 60_000 / Number(process.env.EVAL_RPM ?? 14);
let nextSlot = 0;
const slot = async () => { const t = Math.max(Date.now(), nextSlot); nextSlot = t + gap; await new Promise((res) => setTimeout(res, t - Date.now())); };

async function chat(body, tries = 6) {
  for (let i = 0; ; i++) {
    await slot();
    try {
      const r = await fetch(`${BASE}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` }, body: JSON.stringify({ model, temperature: 0.7, ...body }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(`${r.status} ${JSON.stringify(j.error ?? j).slice(0, 300)} ${JSON.stringify(j).match(/\w+PerDay\w*/)?.[0] ?? ''}`);
      calls += 1; tokensIn += j.usage?.prompt_tokens ?? 0; tokensOut += j.usage?.completion_tokens ?? 0;
      return j.choices[0].message;
    } catch (err) {
      if (i >= tries - 1 || /PerDay/.test(err.message)) throw err;
      if (process.env.EVAL_VERBOSE) console.error(`retry ${i + 1}: ${err.message.slice(0, 160)}`);
      await new Promise((res) => setTimeout(res, 4000 * 2 ** i));
    }
  }
}

const tools = toolSpecs();
const toolDefs = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: { type: 'object', properties: t.properties, required: t.required, additionalProperties: false } } }));

async function runDibs(c) {
  const l = new Ledger({ people, timeZone: TZ, eventAt: EVENT_AT, eventName: "Christmas Eve dinner at Nani's" });
  const seen = []; // what is visible in the group, including what Dibs posts there
  const trace = [];
  for (const m of c.messages) {
    const at = Date.parse(m.at);
    const actor = m.who.toLowerCase();
    l.tick(at); for (const o of l.take()) if (o.to === 'group') seen.push({ who: 'Dibs', text: o.text });
    const recent = seen.slice(-15).map((x) => `${x.who}: ${x.text}`).join('\n');
    const messages = [
      { role: 'system', content: systemPrompt(INSTRUCTIONS, l, at) },
      { role: 'user', content: `Recent messages in the group:\n${recent || '(none)'}\n\nNew message in the group from ${m.who} at ${hm(at)}:\n${m.text}` },
    ];
    seen.push({ who: m.who, text: m.text });
    for (let round = 0; round < 2; round++) {
      const reply = await chat({ messages, tools: toolDefs, tool_choice: 'auto' });
      const tc = reply.tool_calls ?? [];
      let retry = false;
      if (!tc.length) break;
      messages.push({ role: 'assistant', content: reply.content ?? '', tool_calls: tc });
      for (const call of tc) {
        const spec = tools.find((t) => t.name === call.function.name);
        let args = {}; try { args = JSON.parse(call.function.arguments || '{}'); } catch {}
        const r = spec ? runTool(spec, l, actor, args, at) : { ok: false, text: 'no such tool' };
        trace.push({ at: m.at, who: m.who, text: m.text, tool: call.function.name, args, result: r.text });
        if (r.text && !r.quiet) seen.push({ who: 'Dibs', text: r.text });
        messages.push({ role: 'tool', tool_call_id: call.id, content: `${r.ok ? 'DONE' : 'NOT DONE'}: ${r.text}` });
        if (!r.ok) retry = true;
      }
      // Ask the model again only if a call failed. In OpenClaw it is asked again either way, and usually stops.
      if (!retry) break;
    }
    for (const o of l.take()) if (o.to === 'group') seen.push({ who: 'Dibs', text: o.text });
  }
  l.tick(ASK_AT); l.take();
  // Its answer: for each real job, the task on its list that matches, if any.
  const answer = {};
  for (const j of c.jobs) {
    const keys = j.keys.map((k) => k.toLowerCase());
    let best; let score = 0;
    for (const t of l.tasks) { const s = keys.filter((k) => t.title.toLowerCase().includes(k)).length; if (s > score) { score = s; best = t; } }
    answer[j.id] = best ? { tracked: true, who: best.state === 'open' ? null : l.name(best.state === 'done' ? best.doneBy : best.owner), done: best.state === 'done', title: best.title } : { tracked: false, who: null, done: false };
  }
  return { answer, board: l.board(ASK_AT), trace };
}

async function runPlain(c) {
  const transcript = c.messages.map((m) => `[${hm(Date.parse(m.at))}] ${m.who}: ${m.text}`).join('\n');
  const jobs = c.jobs.map((j) => `- ${j.id}: ${j.title}`).join('\n');
  const reply = await chat({
    messages: [
      { role: 'system', content: 'You are a helpful assistant in a family group chat that is planning Christmas Eve dinner at Nani\'s (24 December, 7pm). People: Priya, Arjun, Meera, Dev, Kabir.' },
      { role: 'user', content: `Here is the group chat so far:\n\n${transcript}\n\nIt is now ${hm(ASK_AT)}. For each job below, tell us who has said they will do it (one name), or null if nobody has, and whether it is already done.\n${jobs}\n\nAnswer only with JSON like {"table": {"who": "Priya", "done": false}, "cab": {"who": null, "done": false}}.` },
    ],
    response_format: { type: 'json_object' },
  });
  let answer = {};
  try { answer = JSON.parse(String(reply.content).replace(/^```(json)?|```$/g, '').trim()); } catch { answer = { _unparsed: reply.content }; }
  for (const j of c.jobs) { const a = answer[j.id] ?? {}; answer[j.id] = { tracked: true, who: a.who ? String(a.who) : null, done: Boolean(a.done) }; }
  return { answer };
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

const started = Date.now();
mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
// Free tiers have a daily cap. Each finished chat is saved at once, so a stopped run carries on where it left off.
for (let run = 1; run <= Number(runs); run++) {
  const out = new URL(`./results/${mode}-${model.replace(/[^\w.-]+/g, '_')}-run${run}.json`, import.meta.url);
  const part = new URL(`${out.href}.partial`);
  let done = [];
  try { done = JSON.parse(readFileSync(part, 'utf8')); } catch {}
  const save = () => writeFileSync(part, JSON.stringify(done));
  let stopped = false;
  await pool(chats.filter((c) => !done.some((d) => d.id === c.id)), Number(conc), async (c) => {
    if (stopped) return;
    try { done.push({ id: c.id, ...(mode === 'dibs' ? await runDibs(c) : await runPlain(c)) }); save(); console.error(`${c.id} done (${done.length}/${chats.length})`); }
    catch (err) { console.error(`${c.id}: ${err.message.slice(0, 200)}`); if (/PerDay/.test(err.message)) stopped = true; }
  });
  if (done.length < chats.length) { console.log(`stopped with ${done.length}/${chats.length} chats saved in ${part.pathname}; run the same command again to carry on`); process.exit(2); }
  const results = chats.map((c) => done.find((d) => d.id === c.id));
  writeFileSync(out, JSON.stringify({ mode, model, run, at: new Date().toISOString(), results }, null, 1));
  console.log(`${mode} ${model} run ${run}: ${results.length} chats, ${calls} model calls this session, ${tokensIn} in / ${tokensOut} out tokens, ${Math.round((Date.now() - started) / 1000)}s → ${out.pathname}`);
}
