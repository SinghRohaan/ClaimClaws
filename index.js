// The OpenClaw plugin. Connects the rules in src/ledger.js to OpenClaw:
// who is writing (from the channel, never from the text), the tools the model can call,
// what the model sees each turn, messages Claim Claws sends by itself, and the clock.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';
import { Ledger } from './src/ledger.js';
import { INSTRUCTIONS } from './src/prompt.js';
import { parseLocal } from './src/when.js';
import { toolSpecs, runTool, systemPrompt, TOOL_NAMES } from './src/tools.js';


export default definePluginEntry({
  id: 'claim-claws',
  name: 'Claim Claws',
  description: 'Every job in the group chat gets exactly one person who said they would do it.',
  register(api) {
    const cfg0 = api.pluginConfig ?? {};
    const config = { people: [], group: {}, timeZone: 'Asia/Kolkata', eventAt: '', eventName: '', ...cfg0 };
    const fields = { people: config.people.map(({ id, name }) => ({ id, name })), timeZone: config.timeZone, eventAt: config.eventAt ? parseLocal(config.eventAt, config.timeZone) : null, eventName: config.eventName };

    // OpenClaw loads a plugin more than once (tools, hooks, services): keep one copy per process.
    const shared = (globalThis[Symbol.for('claim-claws')] ??= { ledger: undefined, clockShift: 0, lastText: new Map(), sending: Promise.resolve() });
    const dir = join(api.runtime.state.resolveStateDir(), 'claim-claws');
    const file = join(dir, 'ledger.json');
    const open = () => {
      if (shared.ledger) return shared.ledger;
      if (existsSync(file)) {
        const saved = JSON.parse(readFileSync(file, 'utf8'));
        shared.clockShift = saved.clockShift ?? 0;
        shared.ledger = Ledger.load(saved.ledger, fields);
      } else shared.ledger = new Ledger(fields);
      return shared.ledger;
    };
    const save = () => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(`${file}.tmp`, JSON.stringify({ clockShift: shared.clockShift, ledger: open().save() }, null, 1), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    };
    const now = () => Date.now() + shared.clockShift;

    // ---- who is who ----
    const byTelegram = new Map(config.people.map((p) => [String(p.telegram), p.id]));
    const personFor = (senderId) => byTelegram.get(String(senderId ?? '').replace(/^(telegram|tg):/, ''));
    const parse = (sessionKey = '') => {
      const m = sessionKey.match(/telegram:(group|direct|dm|channel):?([-\w]+)/);
      return m ? { kind: m[1] === 'group' || m[1] === 'channel' ? 'group' : 'direct', id: m[2] } : undefined;
    };
    const target = (to) => (to === 'group' ? String(config.group.id) : config.people.find((p) => p.id === to)?.telegram);

    // ---- messages Claim Claws sends by itself ----
    const deliver = async (messages) => {
      const { sendDurableMessageBatch } = await import('openclaw/plugin-sdk/channel-outbound');
      for (const m of messages) {
        const to = target(m.to);
        if (!to) { api.logger.warn(`dibs: nobody to send to for ${m.to}`); continue; }
        try {
          const r = await sendDurableMessageBatch({ cfg: api.runtime.config.current(), channel: 'telegram', to, payloads: [{ text: m.text }] });
          if (r?.status === 'failed') throw new Error(r.error?.message ?? r.reason ?? 'failed');
        } catch (err) {
          api.logger.warn(`dibs: could not send to ${m.to}: ${err.message}`);
          open().outbox.push(m); // kept, tried again on the next tick
        }
      }
      save();
    };
    const flush = () => {
      const batch = open().take();
      save();
      if (batch.length) shared.sending = shared.sending.then(() => deliver(batch)).catch((e) => api.logger.warn(`dibs: ${e.message}`));
      return shared.sending;
    };

    // ---- what the model sees each turn ----
    api.on('before_prompt_build', (event, ctx) => {
      const chat = parse(ctx.sessionKey);
      if (!chat) return undefined;
      const who = chat.kind === 'direct' ? personFor(chat.id) : undefined;
      return { systemPrompt: systemPrompt(INSTRUCTIONS, open(), now(), { privateWith: who }) };
    });

    // Only Claim Claws' own tools: no memory, files or shell for a chat full of people.
    api.on('before_tool_call', (event) => (TOOL_NAMES.includes(event.toolName) ? undefined : { block: true, blockReason: 'Not available in Claim Claws.' }));

    // ---- tools ----
    api.registerTool((ctx) => {
      const chat = parse(ctx.sessionKey);
      // The writer comes from the channel. In a private chat it is the other person; in a group, the sender OpenClaw attests.
      const actor = chat?.kind === 'direct' ? personFor(chat.id) : personFor(ctx.requesterSenderId);
      return toolSpecs().map((spec) => ({
        name: spec.name, label: spec.name, description: spec.description,
        parameters: { type: 'object', properties: spec.properties, required: spec.required, additionalProperties: false },
        async execute(_id, args) {
          if (!actor) return { content: [{ type: 'text', text: 'NOT DONE: I do not know who wrote this.' }], details: {} };
          const l = open();
          const r = runTool(spec, l, actor, args, now());
          // Say it where it was said, unless it is only bookkeeping in a busy group.
          if (r.text && !(r.quiet && chat?.kind === 'group')) l.say(chat?.kind === 'direct' ? actor : 'group', r.text);
          flush();
          return { content: [{ type: 'text', text: `${r.ok ? 'DONE' : 'NOT DONE'}: ${r.text} (Claim Claws has posted this. Do not repeat it.)` }], details: { ok: r.ok, task: r.task?.n } };
        },
      }));
    }, { names: TOOL_NAMES });

    // ---- the clock ----
    let timer;
    const tick = async () => { open().tick(now()); await flush(); };
    api.registerService({
      id: 'dibs-clock',
      start() { timer = setInterval(() => tick().catch((e) => api.logger.warn(`dibs: ${e.message}`)), 5_000); timer.unref?.(); },
      stop() { clearInterval(timer); },
    });

    // ---- a small local API for the demo page: state, and moving the clock ----
    const local = (req) => ['127.0.0.1', 'localhost'].includes((req.headers.host ?? '').replace(/:\d+$/, ''));
    const send = (res, code, value) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(value)); return true; };
    api.registerHttpRoute({
      path: '/claimclaws', auth: 'plugin', match: 'prefix',
      handler: async (req, res) => {
        if (!local(req)) return send(res, 403, { error: 'local only' });
        const url = new URL(req.url, 'http://localhost');
        if (req.method === 'GET' && url.pathname === '/claimclaws/state') { const l = open(); return send(res, 200, { now: now(), board: l.board(now()), counts: l.counts(), tasks: l.tasks }); }
        if (req.method === 'POST' && url.pathname === '/claimclaws/clock') {
          let s = ''; for await (const c of req) s += c;
          const b = JSON.parse(s || '{}');
          shared.clockShift = Date.parse(b.now) - Date.now(); save(); await tick();
          return send(res, 200, { now: now() });
        }
        if (req.method === 'POST' && url.pathname === '/claimclaws/reset') {
          shared.ledger = new Ledger(fields); shared.clockShift = 0; save();
          return send(res, 200, { ok: true });
        }
        return send(res, 404, { error: 'not found' });
      },
    });
  },
});
