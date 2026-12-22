// A pretend Telegram for trying Claim Claws on one computer.
// It speaks enough of the Telegram Bot API for OpenClaw's real Telegram channel, so OpenClaw
// cannot tell it apart from Telegram. It also serves a page with one phone per person.
//
//   node sim/telegram.mjs [port] [house.json]
//
// Point OpenClaw at it with channels.telegram.apiRoot = "http://127.0.0.1:<port>".
import http from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.argv[2] ?? 18960);
const houseFile = process.argv[3] ?? new URL('./house.json', import.meta.url);
const house = JSON.parse(readFileSync(houseFile, 'utf8'));
const page = new URL('./page.html', import.meta.url);

const BOT = { id: 7000001, is_bot: true, first_name: 'Claim Claws', username: 'claimclaws_bot', can_join_groups: true, can_read_all_group_messages: true, supports_inline_queries: false };
const people = house.people.map((p, i) => ({ ...p, tgId: p.tgId ?? 1001 + i }));
const group = { id: house.group.id ?? -1001900000001, type: 'supergroup', title: house.group.title };

let nextUpdate = Math.floor(Date.now() / 1000); // keeps rising across restarts, as OpenClaw remembers the last one it saw
let nextMessage = Math.floor(Date.now() / 1000) % 1_000_000_000; // unique across restarts too
const updates = [];            // what the bot has not fetched yet
const log = [];                // everything, for the page: { n, chat, from, text, at }
const waiters = new Set();     // long polls waiting for updates
const out = new Set();         // page clients waiting for new log lines
let clockShift = 0;            // the page can move time forward; the bot learns it through message dates
const now = () => Date.now() + clockShift;

const user = (p) => ({ id: p.tgId, is_bot: false, first_name: p.name, username: p.id, language_code: 'en' });
const chatFor = (id) => (Number(id) === group.id ? group : (() => { const p = people.find((x) => x.tgId === Number(id)); return p ? { id: p.tgId, type: 'private', first_name: p.name, username: p.id } : undefined; })());

function record(chatId, from, text, extra = {}) {
  const n = nextMessage++;
  const entry = { n, chat: Number(chatId), from, text, at: now(), ...extra };
  log.push(entry);
  for (const res of out) { res.write(`data: ${JSON.stringify(entry)}\n\n`); }
  return entry;
}

function wake() {
  for (const w of [...waiters]) w();
}

// A person writes, either in the family group or to the bot directly.
export function personSays(personId, where, text) {
  const p = people.find((x) => x.id === personId);
  if (!p) throw new Error(`nobody called ${personId}`);
  const chat = where === 'group' ? group : chatFor(p.tgId);
  const entry = record(chat.id, p.id, text);
  updates.push({ update_id: nextUpdate++, message: { message_id: entry.n, from: user(p), chat, date: Math.floor(entry.at / 1000), text } });
  wake();
  return entry;
}

const ok = (result) => ({ ok: true, result });
const fail = (code, description) => ({ ok: false, error_code: code, description });

function botMessage(chatId, text, extra = {}) {
  const chat = chatFor(chatId);
  if (!chat) return fail(400, 'Bad Request: chat not found');
  const entry = record(chat.id, 'dibs', text, extra);
  return ok({ message_id: entry.n, from: BOT, chat, date: Math.floor(entry.at / 1000), text });
}

const methods = {
  getMe: () => ok(BOT),
  logOut: () => ok(true),
  close: () => ok(true),
  getWebhookInfo: () => ok({ url: '', has_custom_certificate: false, pending_update_count: updates.length }),
  deleteWebhook: () => ok(true),
  setWebhook: () => ok(true),
  setMyCommands: () => ok(true),
  deleteMyCommands: () => ok(true),
  getMyCommands: () => ok([]),
  setMyDescription: () => ok(true),
  setMyShortDescription: () => ok(true),
  setChatMenuButton: () => ok(true),
  sendChatAction: () => ok(true),
  setMessageReaction: () => ok(true),
  answerCallbackQuery: () => ok(true),
  deleteMessage: () => ok(true),
  getChat: (b) => (chatFor(b.chat_id) ? ok(chatFor(b.chat_id)) : fail(400, 'Bad Request: chat not found')),
  getChatMember: (b) => { const p = people.find((x) => x.tgId === Number(b.user_id)); return ok({ status: Number(b.user_id) === BOT.id ? 'administrator' : 'member', user: p ? user(p) : BOT }); },
  getChatAdministrators: () => ok([]),
  getChatMemberCount: () => ok(people.length + 1),
  sendMessage: (b) => botMessage(b.chat_id, String(b.text ?? '')),
  editMessageText: (b) => {
    const m = log.find((x) => x.n === Number(b.message_id));
    if (!m) return fail(400, 'Bad Request: message to edit not found');
    m.text = String(b.text ?? m.text);
    for (const res of out) res.write(`data: ${JSON.stringify({ ...m, edited: true })}\n\n`);
    return ok({ message_id: m.n, from: BOT, chat: chatFor(m.chat), date: Math.floor(m.at / 1000), text: m.text });
  },
  getUpdates: (b) => {
    const offset = Number(b.offset ?? 0);
    while (updates.length && updates[0].update_id < offset) updates.shift();
    return ok(updates.filter((u) => u.update_id >= offset).slice(0, Number(b.limit ?? 100)));
  },
};

async function readBody(req) {
  let raw = '';
  for await (const c of req) raw += c;
  const type = req.headers['content-type'] ?? '';
  if (!raw) return {};
  if (type.includes('application/json')) return JSON.parse(raw);
  if (type.includes('x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
  if (type.includes('multipart/form-data')) {
    const boundary = type.split('boundary=')[1];
    const fields = {};
    for (const part of raw.split(`--${boundary}`)) {
      const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
      if (m) fields[m[1]] = m[2];
    }
    return fields;
  }
  try { return JSON.parse(raw); } catch { return {}; }
}

const unknown = new Set();
const send = (res, code, value, type = 'application/json') => {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(value) : value);
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const bot = url.pathname.match(/^\/bot([^/]+)\/(\w+)$/);
    if (bot) {
      const [, , method] = bot;
      const body = { ...Object.fromEntries(url.searchParams), ...(await readBody(req)) };
      const fn = methods[method];
      if (!fn) {
        if (!unknown.has(method)) { unknown.add(method); console.log(`telegram sim: answered unknown method ${method} with true`); }
        return send(res, 200, ok(true));
      }
      if (method === 'getUpdates') {
        const first = fn(body);
        const timeout = Math.min(Number(body.timeout ?? 0), 25) * 1000;
        if (first.result.length || !timeout) return send(res, 200, first);
        let done = false;
        const finish = () => { if (done) return; done = true; waiters.delete(finish); clearTimeout(timer); send(res, 200, fn(body)); };
        const timer = setTimeout(finish, timeout);
        waiters.add(finish);
        req.on('close', () => { if (!done) { done = true; waiters.delete(finish); clearTimeout(timer); } });
        return;
      }
      return send(res, 200, fn(body));
    }

    // ---- the page and its small API ----
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, readFileSync(page, 'utf8'), 'text/html');
    if (req.method === 'GET' && url.pathname === '/api/house') return send(res, 200, { people: people.map(({ id, name, tgId, colour }) => ({ id, name, tgId, colour })), group, bot: BOT, now: now() });
    if (req.method === 'GET' && url.pathname === '/api/log') return send(res, 200, { now: now(), log: log.filter((m) => m.n > Number(url.searchParams.get('after') ?? 0)) });
    if (req.method === 'GET' && url.pathname === '/api/stream') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(': hello\n\n');
      out.add(res);
      req.on('close', () => out.delete(res));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/say') {
      const b = await readBody(req);
      if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 2000) return send(res, 400, { error: 'Say something.' });
      return send(res, 200, personSays(b.from, b.where === 'dm' ? 'dm' : 'group', b.text.trim()));
    }
    if (req.method === 'GET' && url.pathname === '/api/board') {
      try {
        const r = await fetch(`${process.env.CLAIMCLAWS_GATEWAY ?? 'http://127.0.0.1:18970'}/claimclaws/state`);
        return send(res, 200, await r.json());
      } catch { return send(res, 200, { board: '', tasks: [], counts: {} }); }
    }
    if (req.method === 'POST' && url.pathname === '/api/caption') {
      const b = await readBody(req);
      for (const r of out) r.write(`data: ${JSON.stringify({ caption: String(b.text ?? '') })}\n\n`);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/clock') {
      const b = await readBody(req);
      clockShift = Date.parse(b.now) - Date.now();
      for (const r of out) r.write(`data: ${JSON.stringify({ clock: now() })}\n\n`);
      // The plugin keeps its own clock; move it too.
      try { await fetch(`${process.env.CLAIMCLAWS_GATEWAY ?? 'http://127.0.0.1:18970'}/claimclaws/clock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ now: new Date(now()).toISOString() }) }); } catch (e) { console.log(`could not move the Claim Claws clock: ${e.message}`); }
      return send(res, 200, { now: now() });
    }
    if (req.method === 'POST' && url.pathname === '/api/reset') {
      log.length = 0; updates.length = 0;
      for (const res2 of out) res2.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    return send(res, 500, fail(500, String(err.message ?? err)));
  }
}).listen(port, '127.0.0.1', () => console.log(`telegram sim on http://127.0.0.1:${port}`));
