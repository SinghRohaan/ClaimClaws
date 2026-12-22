// Writes a separate OpenClaw setup for Claim Claws, so your own ~/.openclaw is never read or changed.
//   node scripts/config.mjs <name> [model] [telegram api root]
// model:  "fake" (no key, for plumbing checks) or a Requesty model such as "requesty/claude-sonnet-5-5"
// telegram api root: the pretend Telegram (default http://127.0.0.1:18960) or "real" for real Telegram
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const [name = 'claimclaws', model = 'fake', apiRoot = 'http://127.0.0.1:18960', variant = 'dibs'] = process.argv.slice(2);
const root = resolve(import.meta.dirname, '..');
const dir = resolve(process.env.CLAIMCLAWS_HOME ?? resolve(homedir(), '.claimclaws'), name);
mkdirSync(resolve(dir, 'workspace'), { recursive: true, mode: 0o700 });
const house = JSON.parse(readFileSync(resolve(root, 'sim/house.json'), 'utf8'));
const people = house.people.map((p, i) => ({ id: p.id, name: p.name, telegram: String(p.tgId ?? 1001 + i) }));
const real = apiRoot === 'real';

const providers = {};
// "gemini/<model>": Google's OpenAI-compatible endpoint. The key comes from GEMINI_API_KEY.
if (model.startsWith('gemini/')) {
  providers.gemini = {
    api: 'openai-completions', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: '${GEMINI_API_KEY}',
    models: [...new Set([model.slice(7), 'gemini-flash-lite-latest'])].map((id) => ({ id, name: id, input: ['text'], reasoning: false, contextWindow: 200000, maxTokens: 4096, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } })),
  };
}
if (model === 'fake') {
  providers.fake = {
    api: 'openai-completions', baseUrl: 'http://127.0.0.1:11556/v1', apiKey: 'fake-local',
    models: [{ id: 'fake', name: 'fake', input: ['text'], reasoning: false, contextWindow: 200000, maxTokens: 4096, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  };
}

const config = {
  gateway: { mode: 'local', port: Number(process.env.DIBS_PORT ?? 18970), bind: 'loopback', auth: { mode: 'token', token: 'local-test-only' } },
  session: { dmScope: 'per-channel-peer' },
  agents: {
    defaults: {
      model: { primary: model === 'fake' ? 'fake/fake' : model, ...(model.startsWith('gemini/') ? { fallbacks: ['gemini/gemini-flash-lite-latest'] } : {}) },
      workspace: resolve(dir, 'workspace'),
      skipBootstrap: true,
      timeoutSeconds: 180,
      thinkingDefault: 'off',
      compaction: { reserveTokens: 2000, reserveTokensFloor: 0, keepRecentTokens: 6000, memoryFlush: { enabled: false } },
      heartbeat: { every: '0m' },
      userTimezone: house.timeZone ?? 'Asia/Kolkata',
    },
  },
  ...(Object.keys(providers).length ? { models: { mode: 'merge', providers } } : {}),
  messages: { groupChat: { unmentionedInbound: 'room_event', visibleReplies: 'message_tool' } },
  channels: {
    telegram: {
      enabled: true,
      ...(real ? {} : { botToken: '7000001:local-pretend-token', apiRoot }),
      dmPolicy: 'allowlist',
      allowFrom: people.map((p) => p.telegram),
      groupPolicy: 'allowlist',
      groupAllowFrom: people.map((p) => p.telegram),
      groups: { [String(house.group.id)]: { requireMention: false } },
      streaming: { mode: 'off' },
    },
  },
  tools: { toolSearch: false, allow: ['dibs_need', 'dibs_take', 'dibs_suggest', 'dibs_cant', 'dibs_done', 'dibs_board'] },
  plugins: {
    allow: ['claim-claws', 'telegram', ...(model.startsWith('requesty/') ? ['requesty'] : [])],
    load: { paths: [root] },
    entries: {
      'claim-claws': {
        enabled: true,
        hooks: { allowConversationAccess: true },
        config: { variant, people, group: { id: String(house.group.id), title: house.group.title }, timeZone: house.timeZone ?? 'Asia/Kolkata', eventAt: house.eventAt ?? '', eventName: house.eventName ?? '' },
      },
    },
  },
};
writeFileSync(resolve(dir, 'openclaw.json'), JSON.stringify(config, null, 2), { mode: 0o600 });
console.log(dir);
