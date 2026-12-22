// The six tools the model can call, shared by the OpenClaw plugin and the eval, so both run the same thing.
// `actor` is the person writing, as the channel reports it. No tool lets the model choose who that is.
import { parseLocal } from './when.js';

const str = (description) => ({ type: 'string', description });
const TASK = str('The job: its # number from the list if it is there, otherwise a short name like "book the table"');
const DUE = str('When it is needed by, as "YYYY-MM-DD HH:MM" local time, or empty if not said');

export const TOOL_NAMES = ['dibs_need', 'dibs_take', 'dibs_suggest', 'dibs_cant', 'dibs_done', 'dibs_board'];

export function toolSpecs() {
  return [
    { name: 'dibs_need', description: 'Add a job the group needs done that nobody has taken yet.', properties: { title: str('Short name of the job, e.g. "book the table for 12"'), due: DUE }, required: ['title'], run: (l, actor, a, at) => l.need(actor, a, at) },
    { name: 'dibs_take', description: 'The person writing says they will do a job themselves. sure=false for maybe/try/probably.', properties: { task: TASK, due: DUE, sure: { type: 'boolean', description: 'false if they only said maybe, probably, or will try' } }, required: ['task'], run: (l, actor, a, at) => l.dibs(actor, { task: a.task, title: a.task, due: a.due, sure: a.sure !== false }, at) },
    { name: 'dibs_suggest', description: 'The person writing names SOMEONE ELSE for a job. That person is asked privately; nobody has it until they say yes.', properties: { task: TASK, person: str('The name of the person suggested'), due: DUE }, required: ['task', 'person'], run: (l, actor, a, at) => l.suggest(actor, { task: a.task, title: a.task, person: a.person, due: a.due }, at) },
    { name: 'dibs_cant', description: "The person writing can't do a job: hands back their own, or says no when asked.", properties: { task: TASK }, required: ['task'], run: (l, actor, a, at) => l.cant(actor, { task: a.task, title: a.task }, at) },
    { name: 'dibs_done', description: 'The person writing says a job is done.', properties: { task: TASK, detail: str('Booking reference, time, place or other detail they gave, in their words, or empty') }, required: ['task'], run: (l, actor, a, at) => l.done(actor, { task: a.task, title: a.task, detail: a.detail }, at) },
    { name: 'dibs_board', description: 'Show who has what. mine=true for only the jobs of the person writing.', properties: { mine: { type: 'boolean' } }, required: [], run: (l, actor, a, at) => ({ ok: true, text: l.board(at, a.mine ? { forPerson: actor } : {}) }) },
  ];
}

// Runs one tool call against the ledger. Returns the ledger's result.
export function runTool(spec, ledger, actor, args, at) {
  const a = { ...(args ?? {}) };
  // A due date only counts if it is in the future and not long after the big day. Small models get the year wrong.
  const due = a.due ? parseLocal(a.due, ledger.timeZone) : undefined;
  const latest = (ledger.eventAt ?? at + 30 * 86_400_000) + 2 * 86_400_000;
  if (due && due > at && due <= latest) a.due = due; else delete a.due;
  return spec.run(ledger, actor, a, at);
}

export function systemPrompt(instructions, ledger, at, { privateWith } = {}) {
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: ledger.timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(at);
  const mine = privateWith ? `\n\nTHIS IS A PRIVATE CHAT WITH ${ledger.name(privateWith).toUpperCase()}. Jobs ${ledger.name(privateWith)} has or was asked about:\n${ledger.board(at, { forPerson: privateWith })}` : '';
  return `${instructions}\n\nNow: ${local} (${ledger.timeZone}).${ledger.eventName ? ` The group is planning: ${ledger.eventName}${ledger.eventAt ? `, ${ledger.when(ledger.eventAt)}` : ''}.` : ''}\nPeople: ${ledger.people.map((p) => p.name).join(', ')}.\n\nTHE LIST\n${ledger.board(at)}${mine}`;
}
