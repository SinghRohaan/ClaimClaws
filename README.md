# Claim Claws 🦞

**Everyone said "I'll do it". Nobody did it.**

The name: you *claim* a job by calling dibs, Santa *Claus* is watching the deadline, and it runs on Open*Claw*.

Claim Claws is an [OpenClaw](https://docs.openclaw.ai) plugin for family and friends group chats. Add it to the group that is planning Christmas dinner, a trip or a wedding, and every job gets **exactly one person who said they would do it**, in their own words, and a reminder before it is due.

![The demo page: the family group, each person's private chat with Claim Claws, and the list of who has dibs](docs/img/board.png)

## Why

In a busy group chat, jobs fall through in the same few ways:

| What people write | What everyone assumes | What is true |
|---|---|---|
| "Dev can pick up Nani" | Dev is picking up Nani | Dev never answered |
| "I can probably get the cake" | The cake is sorted | Nobody said yes |
| "I'll book the table" … two days later, Meera: "I'll book it too" | Booked | Booked twice, or each thinks the other did |
| "Something came up, can't do the table anymore" (message 140 of 200) | Still booked | Nobody has it |
| "Someone should book a cab back" | Someone will | Nobody will |

Psychologists call this diffusion of responsibility: the more people who could do something, the more each assumes someone else will. Asking an AI "who's doing what?" at the end doesn't fix it, because the AI makes the same assumptions (see [Results](#results)).

## What it does

- **Only the person writing can take a job.** There is no "who" field the model fills in. OpenClaw tells the plugin who sent the message; the text can't change that.
- **"Dev can do it" asks Dev, privately.** Until Dev says yes, the job is nobody's, and the group is told so.
- **"Maybe", "probably", "I'll try" are noted, not counted.**
- **A second "I'll do it" is told who already has it**, with the time, instead of a double booking.
- **Handing a job back tells the group it is open again**, with the deadline.
- **Reminders come from a clock, not from anyone remembering to ask:** a private nudge to whoever has a job 48 and 20 hours before it is due, a message in the group 36 hours before a job nobody has, one short morning note while anything is unsorted.
- **"Done" keeps the booking reference**, so nobody books again.

The model's only job is reading messy chat ("I've got Nani", "Dev has the car, he can do it", "leave the cake to me") and calling one of six tools. Every rule above is in plain code ([`src/ledger.js`](src/ledger.js)) and every message Claim Claws posts is written by that code, not by the model.

## Where OpenClaw fits

| OpenClaw part | Used for |
|---|---|
| Telegram channel, group and private chats | Reading the family group and talking to each person privately |
| Sender identity from the channel (`requesterSenderId`) | Who is taking a job. Never taken from the message text |
| [Ambient room events](https://docs.openclaw.ai/channels/ambient-room-events) | Claim Claws reads every group message but stays silent unless there is something to say |
| Six plugin tools (`dibs_need`, `dibs_take`, `dibs_suggest`, `dibs_cant`, `dibs_done`, `dibs_board`) | The only things the model can do |
| `before_prompt_build` hook | Puts the current list and the time in front of the model each turn |
| `before_tool_call` hook | Blocks every other tool: no files, shell or memory in a chat full of people |
| Outbound messages and a background service | Private questions, nudges, group warnings and the morning note, sent by the plugin's clock |
| Plugin HTTP route | State and clock for the local demo page |

## Results

Two agents, the same small free model (Google `gemini-3.1-flash-lite`), the same 24 holiday group chats (556 messages, 121 jobs). Each chat runs from 18 to 22 December; the question is who has each job on the morning of the 23rd.

- **Ask at the end** (the usual way): an assistant is shown the whole chat and asked who has each job. It is even given the list of jobs.
- **Claim Claws**: reads the chat one message at a time, as it does in the group, with the same prompt, tools and rules as the plugin.

_The test run is in progress; the table goes here when it finishes._

The chats come from [`eval/scenarios.mjs`](eval/scenarios.mjs): eleven kinds of job story told in varied words, mixed with ordinary chatter. The truth comes from the story, never from a model. I built and tuned Claim Claws on a separate set of 12 chats (`eval/dev.json`); the 24 test chats (`eval/chats.json`, SHA-256 in `eval/chats.sha256`) were generated and locked before either agent saw them, and were run once. Every answer is saved in `eval/results/`.

Limits of this test: the chats are made up and in one style of English; one small model; one run. The eval calls the model directly with the plugin's own prompt, tools and rules (`src/tools.js`, `src/ledger.js`) instead of going through the OpenClaw gateway, so 600 messages fit in a free tier. The demo video runs the full path: pretend Telegram → OpenClaw → Gemini → Claim Claws.

## Try it

Needs [OpenClaw](https://docs.openclaw.ai) 2026.12.14 or later (Node 24.16+) and a model. The setup below uses a free [Gemini API key](https://aistudio.google.com/apikey); any OpenClaw provider works. Everything stays on your computer in `~/.claimclaws/`; your own `~/.openclaw` is not read or changed.

```bash
git clone https://github.com/SinghRohaan/ClaimClaws && cd ClaimClaws
npm test                                            # the rules, no model needed
node scripts/config.mjs demo gemini/gemini-3.1-flash-lite
node sim/telegram.mjs &                             # a pretend Telegram on 127.0.0.1:18960
GEMINI_API_KEY=... ./scripts/start.sh demo          # OpenClaw, with Claim Claws
```

Open <http://127.0.0.1:18960>. Write as any of the five cousins, in the group or privately to Claim Claws. `node scripts/demo.mjs` plays the demo week (and records it, if Playwright is installed).

### On real Telegram

1. Make a bot with [@BotFather](https://t.me/BotFather). Send it `/setprivacy` → Disable, so it can read the group.
2. Put your family's Telegram user ids and the group id in `sim/house.json`.
3. `node scripts/config.mjs home gemini/gemini-3.1-flash-lite real`, add your bot token as `channels.telegram.botToken` in `~/.claimclaws/home/openclaw.json`, then `./scripts/start.sh home`.

### Check it yourself

| Command | What it checks |
|---|---|
| `npm test` | The rules: first dibs wins, suggestions only ask, maybe is not yes, hand-backs reopen, reminders once each |
| `node eval/scenarios.mjs 24 1225` | Rebuilds the test chats (compare with `eval/chats.sha256`) |
| `node eval/run.mjs <dibs\|plain> <model> 1 eval/chats.json` | Runs an agent on the chats. `EVAL_BASE_URL` and a key for any OpenAI-compatible endpoint |
| `node eval/score.mjs eval/results/<file>.json` | The score, by kind of job story |

## Limits

- Claim Claws trusts that the person who says "done" did it. It keeps their words and any reference; it doesn't check the restaurant.
- A small model still misreads some messages (for example "how is everyone getting back? need a cab" as a question, not a job). Every misreading is in the saved traces.
- One group per setup. Names must be unique in the group.
- Made-up families. No real family has used it yet.

## Disclosure

Built for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16). Model: Google Gemini (`gemini-3.1-flash-lite`, for the test and the demo) through Google's OpenAI-compatible endpoint, on the free tier. No other third-party code; no paid service is required. Written with help from an AI coding assistant. All people and chats are made up.

MIT licence.
