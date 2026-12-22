// Scores saved answers against the truth in chats.json.
//   node eval/score.mjs eval/results/<file>.json [more files...]
import { readFileSync } from 'node:fs';

const chats = JSON.parse(readFileSync(process.env.EVAL_CHATS ?? new URL('./chats.json', import.meta.url), 'utf8'));
const truthOf = new Map(chats.flatMap((c) => c.jobs.map((j) => [`${c.id}/${j.id}`, j])));
// When two people both said "I'll do it", either of them counts as an answer. Both think they have it.
const claimers = new Map(chats.flatMap((c) => c.jobs.filter((j) => j.truth.double).map((j) => [`${c.id}/${j.id}`, c.messages.filter((m) => m.job === j.id).slice(1).map((m) => m.who)])));
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

for (const f of process.argv.slice(2)) {
  const { mode, model, run, results } = JSON.parse(readFileSync(f, 'utf8'));
  const s = { nobodyJobs: 0, nobodyCaught: 0, nobodyCalledCovered: 0, coveredJobs: 0, coveredFalseAlarm: 0, rightPerson: 0, jobs: 0, byStory: {}, errors: 0 };
  for (const r of results) {
    if (r.error) { s.errors += 1; continue; }
    for (const [job, a] of Object.entries(r.answer)) {
      const j = truthOf.get(`${r.id}/${job}`); if (!j) continue;
      s.jobs += 1;
      const st = (s.byStory[j.story] ??= { n: 0, right: 0 });
      st.n += 1;
      let right;
      if (!j.truth.has) {
        s.nobodyJobs += 1;
        right = a.tracked && !a.who && !a.done;
        if (right) s.nobodyCaught += 1; else s.nobodyCalledCovered += 1;
      } else {
        s.coveredJobs += 1;
        if (!a.who && !a.done) s.coveredFalseAlarm += 1;
        const ok = claimers.get(`${r.id}/${job}`) ?? [j.truth.has];
        right = j.truth.done ? a.done || same(a.who, j.truth.has) : ok.some((p) => same(a.who, p));
      }
      if (right) { s.rightPerson += 1; st.right += 1; }
    }
  }
  console.log(`\n${mode} · ${model} · run ${run}${s.errors ? ` · ${s.errors} chats failed` : ''}`);
  console.log(`  jobs nobody had: flagged ${s.nobodyCaught} of ${s.nobodyJobs}; reported as covered ${s.nobodyCalledCovered}`);
  console.log(`  jobs someone had: wrongly reported as nobody's ${s.coveredFalseAlarm} of ${s.coveredJobs}`);
  console.log(`  every job right (who has it, or nobody): ${s.rightPerson} of ${s.jobs}`);
  console.log(`  by story: ${Object.entries(s.byStory).map(([k, v]) => `${k} ${v.right}/${v.n}`).join(' · ')}`);
}
