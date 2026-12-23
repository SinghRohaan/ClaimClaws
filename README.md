<p align="center">
  <img src="docs/img/hero.png" alt="Claim Claws: everyone said I'll do it, now exactly one person does" width="100%">
</p>

<p align="center">
  <a href="#-see-it"><b>Demo</b></a> ·
  <a href="#-how-it-works"><b>How it works</b></a> ·
  <a href="#-results"><b>Results</b></a> ·
  <a href="#-try-it-in-5-minutes"><b>Try it</b></a>
</p>

<p align="center">
  <img alt="OpenClaw plugin" src="https://img.shields.io/badge/OpenClaw-plugin-ff4b3e?style=flat-square">
  <img alt="Telegram" src="https://img.shields.io/badge/channel-Telegram-229ED9?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/rule%20tests-9%20passing-1f9d55?style=flat-square">
  <img alt="Missed jobs" src="https://img.shields.io/badge/missed%20jobs-6%2F55%20vs%2015%2F55-ff7a45?style=flat-square">
  <img alt="Model" src="https://img.shields.io/badge/model-any%20%28free%20Gemini%20works%29-4b5563?style=flat-square">
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-0d1117?style=flat-square">
</p>

---

**Claim Claws** is an [OpenClaw](https://docs.openclaw.ai) plugin for family and friends group chats. Add it to the group planning Christmas dinner, a trip or a wedding, and every job gets **exactly one person who said they would do it**, in their own words, plus a reminder before it is due.

> The name: you *claim* a job by calling dibs, Santa *Claus* is watching the deadline, and it runs on Open*Claw*. 🦞

## 🎬 See it

<p align="center">
  <img src="docs/img/demo.gif" alt="Claim Claws in a family group chat: claims, a private question, a hand-back and reminders" width="100%">
</p>

<p align="center">
  🎬 <a href="docs/claim-claws-launch.mp4"><b>Launch video</b></a> (100 s, with sound) &nbsp;·&nbsp; ▶️ <a href="docs/claim-claws-demo.mp4"><b>Unedited real run</b></a> &nbsp;·&nbsp; real OpenClaw gateway, real Gemini, made-up family
</p>

## 😩 The problem

<p align="center"><img src="docs/img/problem.jpg" alt="Three ways jobs get lost: Dev never said yes, a probably heard as a promise, a change of plans lost at message 140" width="100%"></p>

Psychologists call it *diffusion of responsibility*: the more people who could do something, the more each assumes someone else will. Asking an AI "who's doing what?" at the end doesn't fix it, because the AI makes the same assumptions ([see the results](#-results)).

<details>
<summary><b>The five ways jobs fall through</b></summary>

| What people write | What everyone assumes | What is true |
|---|---|---|
| "Dev can pick up Nani" | Dev is picking up Nani | Dev never answered |
| "I can probably get the cake" | The cake is sorted | Nobody said yes |
| "I'll book the table" … then Meera: "I'll book it too" | Booked | Booked twice, or each thinks the other did |
| "Something came up, can't do the table" (message 140 of 200) | Still booked | Nobody has it |
| "Someone should book a cab back" | Someone will | Nobody will |

</details>

## ✨ What it does

<table>
<tr>
<td width="50%" valign="top"><img src="docs/img/f-claim.jpg" alt="Priya says she'll book the table, and she has dibs"><br><b>Say it, and it's yours.</b> Only the person writing can take a job. OpenClaw says who sent the message; the text can't change that.</td>
<td width="50%" valign="top"><img src="docs/img/f-double.jpg" alt="Meera offers too and is told Priya already has it"><br><b>No double bookings.</b> A second "I'll do it" is told who already has it, and since when.</td>
</tr>
<tr>
<td valign="top"><img src="docs/img/f-ask.jpg" alt="Kabir volunteers Dev; Claim Claws asks Dev privately, and Dev says yes"><br><b>Only Dev can say yes for Dev.</b> Naming someone sends them a private question. Until they answer, the job is nobody's.</td>
<td valign="top"><img src="docs/img/f-maybe.jpg" alt="Kabir can probably get the cake; the cake stays open"><br><b>"Probably" isn't a yes.</b> Maybes are noted next to the job, which stays open.</td>
</tr>
<tr>
<td valign="top"><img src="docs/img/f-handback.jpg" alt="Priya drops out, the group hears it, Arjun takes it"><br><b>Dropped jobs go back to the group.</b> A hand-back is announced with its deadline, and anyone can take it with one word: "dibs".</td>
<td valign="top"><img src="docs/img/f-clock.jpg" alt="The day before, a warning about the cake, and Kabir takes it"><br><b>The clock does the nagging.</b> Private nudges 48 and 20 hours before a job is due, a group warning 36 hours before a job nobody has, one morning note while anything is unsorted.</td>
</tr>
</table>

"Done" keeps the booking reference, so nobody books it again. Bot messages in these pictures are word for word from a real run.

## 🧠 How it works

<p align="center"><img src="docs/img/how.jpg" alt="The model reads the chat. The code keeps the promises." width="100%"></p>

The model's only job is reading messy chat ("I've got Nani", "Dev has the car, he can do it", "leave the cake to me") and calling one of six tools. **Every rule is plain code** in [`src/ledger.js`](src/ledger.js), and every message Claim Claws posts is written by that code, not by the model.

```mermaid
flowchart LR
  A["👨‍👩‍👧 Family group<br/>on Telegram"] -->|every message| B["OpenClaw gateway<br/>Telegram channel"]
  B -->|"who wrote it<br/>(from Telegram, not the text)"| C["Claim Claws plugin"]
  C -->|"the list + the time"| M["Model<br/>(any provider)"]
  M -->|"one of 6 tools"| C
  C --> L[("Ledger<br/>plain-code rules")]
  K["⏰ Clock service"] --> L
  L -->|"group posts, private<br/>questions, nudges"| B
```

<details>
<summary><b>Every OpenClaw part it uses</b></summary>

| OpenClaw part | Used for |
|---|---|
| Telegram channel, group and private chats | Reading the family group and talking to each person privately |
| Sender identity from the channel (`requesterSenderId`) | Who is taking a job. Never taken from the message text |
| [Ambient room events](https://docs.openclaw.ai/channels/ambient-room-events) | Reads every group message but stays silent unless there is something to say |
| Six plugin tools: `dibs_need`, `dibs_take`, `dibs_suggest`, `dibs_cant`, `dibs_done`, `dibs_board` | The only things the model can do |
| `before_prompt_build` hook | Puts the current list and the time in front of the model each turn |
| `before_tool_call` hook | Blocks every other tool: no files, shell or memory in a chat full of people |
| Outbound messages and a background service | Private questions, nudges, group warnings and the morning note, sent on the plugin's clock |
| Plugin HTTP route | State and clock for the local demo page |

</details>

## 📊 Results

Two agents, the same small free model (Google `gemini-3.1-flash-lite`), the same **24 holiday group chats** (556 messages, 121 jobs). Each chat runs from 18 to 22 December; the question is who has each job on the morning of the 23rd.

- **Ask at the end** (the usual way): an assistant is shown the whole chat and asked who has each job. It is even given the list of jobs.
- **Claim Claws**: reads the chat one message at a time, as it does in the group, with the same prompt, tools and rules as the plugin.

| Same 24 chats, same free model | Ask at the end | **Claim Claws** |
|---|---|---|
| Jobs nobody had: **missed** (reported as covered) | 15 of 55 | **6 of 55** |
| Jobs someone had: wrongly reported as nobody's | **0 of 66** | 5 of 66 |
| Every job right (who has it, or nobody) | 106 of 121 | **109 of 121** |
| "I can *probably* do it" kept open | 0 of 11 | **10 of 11** |
| "Dev can do it", Dev never answered, kept open | 6 of 10 | **9 of 10** |

The gap is in the jobs that matter: ones everyone *thinks* are covered. Asked at the end, the model read every "probably" as a yes and missed 15 jobs nobody had; Claim Claws missed 6. It isn't free: Claim Claws wrongly called 5 owned jobs unowned (a false alarm in the group, which is cheaper than a missed pickup), and it occasionally misread a hand-back or a declined suggestion. One run, one model, made-up chats.

<details>
<summary><b>How the test was built, and its limits</b></summary>

The chats come from [`eval/scenarios.mjs`](eval/scenarios.mjs): eleven kinds of job story told in varied words, mixed with ordinary chatter. The truth comes from the story, never from a model. Claim Claws was built and tuned on a separate set of 12 chats (`eval/dev.json`); the 24 test chats (`eval/chats.json`, SHA-256 in `eval/chats.sha256`) were generated and locked before either agent saw them, and were run once. Every answer is saved in `eval/results/`.

Limits: the chats are made up and in one style of English; one small model; one run. The eval calls the model directly with the plugin's own prompt, tools and rules (`src/tools.js`, `src/ledger.js`) instead of going through the OpenClaw gateway, so 600 messages fit in a free tier. The demo runs the full path: pretend Telegram → OpenClaw → Gemini → Claim Claws.

</details>

## 🚀 Try it in 5 minutes

Needs [OpenClaw](https://docs.openclaw.ai) 2026.12.14 or later (Node 24.16+) and a model. The setup below uses a free [Gemini API key](https://aistudio.google.com/apikey); any OpenClaw provider works. Everything stays on your computer in `~/.claimclaws/`; your own `~/.openclaw` is not read or changed.

```bash
git clone https://github.com/SinghRohaan/ClaimClaws && cd ClaimClaws
npm test                                              # the rules, no model needed
node scripts/config.mjs demo gemini/gemini-3.1-flash-lite
node sim/telegram.mjs &                               # a pretend Telegram on 127.0.0.1:18960
GEMINI_API_KEY=... ./scripts/start.sh demo            # OpenClaw, with Claim Claws
```

Open <http://127.0.0.1:18960> and write as any of the five cousins, in the group or privately. `node scripts/demo.mjs` plays the demo week (and records it, if Playwright is installed).

<details>
<summary><b>On real Telegram</b></summary>

1. Make a bot with [@BotFather](https://t.me/BotFather). Send it `/setprivacy` → Disable, so it can read the group.
2. Put your family's Telegram user ids and the group id in `sim/house.json`.
3. `node scripts/config.mjs home gemini/gemini-3.1-flash-lite real`, add your bot token as `channels.telegram.botToken` in `~/.claimclaws/home/openclaw.json`, then `./scripts/start.sh home`.

</details>

<details>
<summary><b>Check it yourself</b></summary>

| Command | What it checks |
|---|---|
| `npm test` | The rules: first dibs wins, suggestions only ask, maybe is not yes, hand-backs reopen, reminders once each |
| `node eval/scenarios.mjs 24 1225` | Rebuilds the test chats (compare with `eval/chats.sha256`) |
| `node eval/run.mjs <dibs\|plain> <model> 1 eval/chats.json` | Runs an agent on the chats. Set `EVAL_BASE_URL` and a key for any OpenAI-compatible endpoint |
| `node eval/score.mjs eval/results/<file>.json` | The score, by kind of job story |

</details>

## ⚠️ Limits

- Claim Claws trusts that the person who says "done" did it. It keeps their words and any reference; it doesn't call the restaurant.
- A small model still misreads some messages (for example "how is everyone getting back? need a cab" read as a question, not a job). Every misreading is in the saved traces.
- One group per setup. Names must be unique in the group.
- Made-up families. No real family has used it yet.

## 📝 Disclosure

Built for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16). Model: Google Gemini (`gemini-3.1-flash-lite`) through Google's OpenAI-compatible endpoint, on the free tier. Launch video: narration by the open-source Kokoro voice model; music and sound effects by ElevenLabs. No other third-party code; no paid service is required. Written with help from an AI coding assistant. All people and chats are made up.

<p align="center"><sub>MIT licence · Made for families who all said "I'll do it" 🎄</sub></p>
