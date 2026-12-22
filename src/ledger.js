// The rules of Claim Claws, with no model and no OpenClaw in them, so they can be tested on their own.
//
// A task is something the group needs done before a date: book the table, collect Nani, buy the cake.
// It is in exactly one state:
//   open     nobody has it. Saying "someone should" or "Dev could" does not change that.
//   mine     one person said they will do it, in their own words.
//   done     the person who has it (or anyone who did it) said it is done.
// Rules that never depend on the model:
//   - Only the person writing can take a task. There is no "who" field to fill in.
//   - A second person who says "I'll do it" is told who already has it, instead of both doing it, or neither.
//   - Naming someone else ("Dev can pick up Nani") only asks Dev. The task stays open until Dev says yes.
//   - "Maybe" and "I'll try" are noted, but the task stays open.
//   - Handing a task back tells the group it is open again.
//   - Reminders come from the clock, not from anyone remembering to ask.

const HOUR = 3_600_000;
export const REMIND_OWNER_BEFORE = [48 * HOUR, 20 * HOUR];   // private nudges to whoever has it
export const WARN_GROUP_BEFORE = 36 * HOUR;                  // the group hears about tasks nobody has
export const ASK_AGAIN_AFTER = 12 * HOUR;                    // someone named for a task who has not answered

export class Ledger {
  constructor({ people, timeZone = 'Asia/Kolkata', eventAt = null, eventName = '' } = {}) {
    this.people = people ?? [];
    this.timeZone = timeZone;
    this.eventAt = eventAt;
    this.eventName = eventName;
    this.tasks = [];
    this.outbox = [];  // { to: 'group' | personId, text }
    this.digestDay = null;
  }

  static load(saved, fields) {
    const l = new Ledger(fields);
    Object.assign(l, saved, { people: fields.people, timeZone: fields.timeZone ?? saved.timeZone });
    return l;
  }

  save() {
    const { people, ...rest } = this;
    return JSON.parse(JSON.stringify(rest));
  }

  // ---- helpers ----
  name(id) { return this.people.find((p) => p.id === id)?.name ?? id; }
  person(nameOrId) {
    const n = String(nameOrId ?? '').trim().toLowerCase().replace(/^@/, '');
    return this.people.find((p) => p.id === n || p.name.toLowerCase() === n || p.name.toLowerCase().split(' ')[0] === n);
  }
  when(ms) {
    if (!ms) return '';
    return new Intl.DateTimeFormat('en-GB', { timeZone: this.timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(ms).replace(':00', '').replace(' am', 'am').replace(' pm', 'pm');
  }
  dueOf(t) { return t.due ?? this.eventAt; }
  find(ref) {
    if (ref === undefined || ref === null || ref === '') return undefined;
    const n = Number(String(ref).replace(/^#/, ''));
    if (Number.isInteger(n) && n > 0) return this.tasks.find((t) => t.n === n);
    // By name: the task that covers most of the words asked for. "the table" finds "book the table at Kebab Corner";
    // "wrap the Secret Santa gifts" does not find "Secret Santa budget".
    const want = words(ref);
    if (!want.size) return undefined;
    let best; let score = 0;
    for (const t of this.tasks) {
      const have = words(t.title);
      const s = [...want].filter((w) => have.has(w)).length / want.size;
      if (s > score || (s === score && best && t.state !== 'done' && best.state === 'done')) { score = s; best = t; }
    }
    return score >= 0.6 ? best : undefined;
  }
  log(t, at, kind, who, text = '') { t.events.push({ at, kind, who, text }); }
  say(to, text) { this.outbox.push({ to, text }); }

  // ---- what people say ----

  // Something the group needs done. Anyone can add one; nobody owns it yet.
  need(actor, { title, due }, at) {
    title = clean(title);
    if (!title) return fail('What needs doing?');
    const same = this.find(title);
    if (same && same.state !== 'done') {
      if (due && !same.due) same.due = due;
      return ok(`#${same.n} ${same.title} is already on the list${same.owner ? ` (${this.name(same.owner)} has dibs)` : ''}.`, same, { quiet: true });
    }
    if (!this.tasks.length && !this.digestDay) this.digestDay = dayOf(at, this.timeZone); // the first morning note is tomorrow
    const t = { n: this.tasks.length + 1, title, due: due ?? null, state: 'open', owner: null, maybe: [], asked: [], addedBy: actor, addedAt: at, doneBy: null, doneAt: null, detail: '', events: [], sent: {} };
    this.tasks.push(t);
    this.log(t, at, 'need', actor);
    return ok(`Added #${t.n} ${t.title}${this.dueOf(t) ? `, needed by ${this.when(this.dueOf(t))}` : ''}. Nobody has dibs yet.`, t, { quiet: true });
  }

  // The person writing says they will do it.
  dibs(actor, { task, title, due, sure = true }, at) {
    let t = this.find(task) ?? (title ? this.find(title) : undefined);
    if (!t) {
      if (!title && !task) return fail('Which task?');
      t = this.need(actor, { title: title ?? task, due }, at).task;
    }
    if (due && !t.due) t.due = due;
    if (t.state === 'done') return ok(`#${t.n} ${t.title} is already done${t.doneBy ? ` (${this.name(t.doneBy)})` : ''}.`, t);
    if (!sure) {
      if (!t.maybe.includes(actor)) t.maybe.push(actor);
      this.log(t, at, 'maybe', actor);
      return ok(`Noted that ${this.name(actor)} might do #${t.n} ${t.title}. It stays open until someone says they will.`, t, { quiet: true });
    }
    if (t.owner === actor) return ok(`${this.name(actor)} already has dibs on #${t.n} ${t.title}.`, t, { quiet: true });
    if (t.owner) {
      this.log(t, at, 'second-dibs', actor);
      const since = t.events.findLast((e) => e.kind === 'dibs' && e.who === t.owner)?.at;
      return ok(`${this.name(t.owner)} already has dibs on #${t.n} ${t.title}${since ? ` (since ${this.when(since)})` : ''}. ${this.name(actor)}, nothing for you to do here unless ${this.name(t.owner)} hands it back.`, t);
    }
    const wasAsked = t.asked.find((a) => a.who === actor);
    t.owner = actor; t.state = 'mine'; t.maybe = t.maybe.filter((p) => p !== actor); t.asked = [];
    // Said yes in private to something they were asked about: the group should know too.
    if (wasAsked) this.say('group', `${this.name(actor)} said yes: ${this.name(actor)} has dibs on #${t.n} ${t.title}.`);
    // Fresh dibs: no nudge for a reminder time that has already passed. The next one still comes.
    t.sent = {};
    const deadline = this.dueOf(t);
    if (deadline) REMIND_OWNER_BEFORE.forEach((before, i) => { if (deadline - at <= before) t.sent[`owner${i}`] = at; });
    if (deadline && deadline - at > REMIND_OWNER_BEFORE.at(-1)) delete t.sent[`owner${REMIND_OWNER_BEFORE.length - 1}`];
    this.log(t, at, 'dibs', actor);
    return ok(`${this.name(actor)} has dibs on #${t.n} ${t.title}${this.dueOf(t) ? ` (by ${this.when(this.dueOf(t))})` : ''}.`, t);
  }

  // The person writing names someone else for a task. That someone is asked privately; the task stays open.
  suggest(actor, { task, title, due, person }, at) {
    const p = this.person(person);
    if (!p) return fail(`Who is ${person}? I only know ${this.people.map((x) => x.name).join(', ')}.`);
    if (p.id === actor) return this.dibs(actor, { task, title, due }, at);
    let t = this.find(task) ?? (title ? this.find(title) : undefined);
    if (!t) t = this.need(actor, { title: title ?? task, due }, at).task;
    if (!t) return fail('Which task?');
    if (due && !t.due) t.due = due;
    if (t.state !== 'open') return ok(`#${t.n} ${t.title} is ${t.state === 'done' ? 'already done' : `already ${this.name(t.owner)}'s`}.`, t);
    if (!t.asked.some((a) => a.who === p.id)) t.asked.push({ who: p.id, by: actor, at });
    this.log(t, at, 'suggest', actor, p.id);
    this.say(p.id, `${this.name(actor)} suggested you for #${t.n} ${t.title}${this.dueOf(t) ? ` (by ${this.when(this.dueOf(t))})` : ''}. Is it yours? Reply "dibs" to take it, or "can't".`);
    return ok(`Asked ${p.name} privately about #${t.n} ${t.title}. Until ${p.name} says yes, nobody has dibs on it.`, t);
  }

  // The person writing says they can't do it (either their own task, or one they were asked about).
  cant(actor, { task, title }, at) {
    const t = this.find(task) ?? this.find(title);
    if (!t) return fail('Which task?');
    if (t.owner === actor) {
      t.owner = null; t.state = 'open'; t.sent = {};
      this.log(t, at, 'handed-back', actor);
      this.say('group', `${this.name(actor)} can't do #${t.n} ${t.title} any more, so nobody has dibs on it${this.dueOf(t) ? ` (needed by ${this.when(this.dueOf(t))})` : ''}. Who can take it? Reply "dibs".`);
      return ok(`Handed back #${t.n} ${t.title}. I've told the group.`, t, { quiet: true });
    }
    const wasAsked = t.asked.some((a) => a.who === actor);
    t.asked = t.asked.filter((a) => a.who !== actor);
    t.maybe = t.maybe.filter((p) => p !== actor);
    this.log(t, at, 'cant', actor);
    if (wasAsked && t.state === 'open') this.say('group', `${this.name(actor)} can't do #${t.n} ${t.title}, so nobody has dibs on it yet. Who can? Reply "dibs".`);
    return ok(`Noted that ${this.name(actor)} can't do #${t.n} ${t.title}.`, t, { quiet: wasAsked });
  }

  // Done. Whoever says it is credited, and a detail (a booking reference, a time) is kept if they gave one.
  done(actor, { task, title, detail = '' }, at) {
    const t = this.find(task) ?? this.find(title);
    if (!t) return fail('Which task is done?');
    if (t.state === 'done') return ok(`#${t.n} ${t.title} was already marked done.`, t, { quiet: true });
    // "I'll book it" is a promise, not a booking. A claim and a done from the same person within a minute is a misreading.
    const claimed = t.events.findLast((e) => e.kind === 'dibs' && e.who === actor)?.at;
    if (t.owner === actor && claimed !== undefined && at - claimed < 60_000) return fail(`${this.name(actor)} only just said they will do #${t.n}. It is done when they say it is done.`);
    const was = t.owner;
    t.state = 'done'; t.doneBy = actor; t.doneAt = at; t.detail = clean(detail);
    if (!t.owner) t.owner = actor;
    this.log(t, at, 'done', actor, t.detail);
    const also = was && was !== actor ? ` (${this.name(was)} had dibs, so ${this.name(was)} can stand down)` : '';
    if (was && was !== actor) this.say(was, `${this.name(actor)} says #${t.n} ${t.title} is done, so you're off the hook.`);
    return ok(`✅ #${t.n} ${t.title}: done by ${this.name(actor)}${t.detail ? ` (${t.detail})` : ''}${also}.`, t);
  }

  // ---- the board ----
  board(at, { forPerson } = {}) {
    const list = this.tasks.filter((t) => !forPerson || t.owner === forPerson || t.asked.some((a) => a.who === forPerson));
    if (!list.length) return forPerson ? 'Nothing is on you.' : 'Nothing on the list yet.';
    const line = (t) => {
      const due = this.dueOf(t) ? ` · by ${this.when(this.dueOf(t))}` : '';
      if (t.state === 'done') return `✅ #${t.n} ${t.title} · ${this.name(t.doneBy)}${t.detail ? ` (${t.detail})` : ''}`;
      if (t.state === 'mine') return `🙋 #${t.n} ${t.title} · ${this.name(t.owner)} has dibs${due}`;
      const extra = [t.asked.length ? `asked ${t.asked.map((a) => this.name(a.who)).join(', ')}` : '', t.maybe.length ? `maybe ${t.maybe.map((p) => this.name(p)).join(', ')}` : ''].filter(Boolean).join('; ');
      return `❗ #${t.n} ${t.title} · nobody has dibs${extra ? ` (${extra})` : ''}${due}`;
    };
    const order = { open: 0, mine: 1, done: 2 };
    return [...list].sort((a, b) => order[a.state] - order[b.state] || a.n - b.n).map(line).join('\n');
  }

  counts() {
    const c = { open: 0, mine: 0, done: 0 };
    for (const t of this.tasks) c[t.state] += 1;
    return c;
  }

  // ---- the clock ----
  // Called every few seconds. Puts reminders in the outbox at most once each.
  tick(at) {
    for (const t of this.tasks) {
      const due = this.dueOf(t);
      if (t.state === 'done' || !due) continue;
      const left = due - at;
      if (t.state === 'mine') {
        REMIND_OWNER_BEFORE.forEach((before, i) => {
          const key = `owner${i}`;
          if (left <= before && left > 0 && !t.sent[key]) {
            t.sent[key] = at;
            this.say(t.owner, i === 0
              ? `Quick check: you have dibs on #${t.n} ${t.title}, needed by ${this.when(due)}. Done already? Reply "done" (and the booking ref if there is one), or "can't" to hand it back.`
              : `#${t.n} ${t.title} is due ${this.when(due)} and it's still on you. Reply "done", or "can't" so someone else can take it.`);
          }
        });
      }
      if (t.state === 'open') {
        for (const a of t.asked) {
          if (!a.again && at - a.at >= ASK_AGAIN_AFTER) {
            a.again = at;
            this.say(a.who, `Still need an answer: can you do #${t.n} ${t.title} (by ${this.when(due)})? Reply "dibs" or "can't".`);
          }
        }
        if (left <= WARN_GROUP_BEFORE && left > 0 && !t.sent.group) {
          t.sent.group = at;
          const asked = t.asked.length ? ` ${t.asked.map((a) => this.name(a.who)).join(' and ')} ${t.asked.length > 1 ? "haven't" : "hasn't"} said yes.` : '';
          this.say('group', `❗ Nobody has dibs on #${t.n} ${t.title}, and it's needed by ${this.when(due)}.${asked} Reply "dibs" to take it.`);
        }
      }
      if (left <= 0 && !t.sent.late) {
        t.sent.late = at;
        this.say('group', `⏰ #${t.n} ${t.title} was needed by ${this.when(due)} and isn't marked done${t.owner ? ` (${this.name(t.owner)} has dibs)` : ''}.`);
      }
    }
    // One short morning note in the group while anything is unsorted.
    const day = dayOf(at, this.timeZone);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: this.timeZone, hour: '2-digit', hour12: false }).format(at));
    const c = this.counts();
    if (hour >= 9 && this.digestDay !== day && (c.open || c.mine) && (!this.eventAt || at < this.eventAt)) {
      this.digestDay = day;
      const left = this.eventAt ? Math.round((Date.parse(dayOf(this.eventAt, this.timeZone)) - Date.parse(day)) / (24 * HOUR)) : null;
      this.say('group', `${left ? `${left === 1 ? 'Tomorrow' : `${left} days to`}${left === 1 ? ':' : ''} ${this.eventName || 'go'}. ` : ''}✅ ${c.done} done · 🙋 ${c.mine} someone has dibs · ❗ ${c.open} nobody has\n${this.board(at)}`);
    }
  }

  take() { const o = this.outbox; this.outbox = []; return o; }
}

function dayOf(at, timeZone) { return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); }
const STOP = new Set(['the', 'a', 'an', 'for', 'to', 'of', 'on', 'at', 'and', 'from', 'up', 'with', 'in', 'our', 'my', 'get', 'do']);
function words(s) { return new Set(String(s).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w))); }
function clean(s) { return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 140); }
function ok(text, task, extra = {}) { return { ok: true, text, task, ...extra }; }
function fail(text) { return { ok: false, text }; }
