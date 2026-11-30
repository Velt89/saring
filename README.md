# Saring — private scam-message screener

**Built for #BuildHybridAI 2026** (Devpost: Firebase Hybrid AI Hackathon).
Web (Chrome) entry — one page, one paste, one verdict.

Paste a WhatsApp / Telegram / DM / airdrop message (Bahasa Indonesia or
English) and Saring tells you whether it looks **safe, suspicious, or
dangerous** — with reasons, red flags, and what to do next.

## Why hybrid matters here

A scam DM is private. Sending it to a cloud model just to check it is
itself a privacy leak. So Saring's split is privacy-driven, not a gimmick:

| | On-device — Gemini Nano | Cloud — Gemini |
|---|---|---|
| When | Default. Short messages, Private / Balanced mode | Only when you tap **"Ask cloud for a deep check"**, or in Cloud mode, or the text is too long for Nano (~12,000 chars) |
| Privacy | Text **never leaves the device** | Text is sent to Google's Gemini API — only with your explicit tap |
| Cost / offline | Free, works offline | Needs internet, uses your Firebase free-tier quota |
| Mode (`firebase/ai`) | `InferenceMode.ONLY_ON_DEVICE` | `InferenceMode.ONLY_IN_CLOUD` |

Before any AI call, a **local heuristic** (`src/rules.js`) checks the text
against a seeded list of verified drainer domains (fake airdrops, fake AML /
wallet-score checks, fake governance votes, fake wallet apps). A known
drainer domain = **dangerous immediately, no AI call, no network**.
The heuristic can only *raise* danger, never lower it — if the model says
"safe" but the domain is known, the verdict stays dangerous.

Every result shows a clear badge: **"On-device • Gemini Nano"** or
**"Cloud • Gemini"** (from the SDK's `inferenceSource` when it reports one,
otherwise the mode that was requested, labelled as such).

## Firebase products used

- **Firebase AI Logic** — all AI inference, via `getAI` + `GoogleAIBackend` +
  `getGenerativeModel(ai, { mode })`. No other AI API is called anywhere.
  See `src/ai.js` — every AI call lives there.
- **App Check** — required for AI Logic; debug provider in local dev
  (see `FIREBASE_SETUP.md`). No real token is hardcoded.
- **Authentication** — anonymous sign-in only (no email / password).
- **Firestore** — opt-in history only (toggle off by default). Stores the
  **SHA-256 hash** of the text, never the raw message — unless you separately
  opt in to saving raw text.
- **Remote Config** — thresholds / cloud model / sample toggle, with local
  defaults in `src/config.js` (`remoteDefaults`) so the app works before
  Remote Config is fetched.

## Quick start

```bash
npm install
npm run build        # vite build -> dist/
npm run dev          # http://localhost:5173
npm test             # heuristic + JSON-parse tests (Node, no Firebase needed)
```

### Chrome setup for on-device (Gemini Nano)

1. Chrome **Desktop 139+** (`chrome://settings/help` to update).
2. Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled**, restart Chrome.
3. Optional: download the model once in DevTools console:
   `await LanguageModel.availability()` → if `downloadable`, run `await LanguageModel.create()`.
   (First download takes a few minutes; afterwards the first check starts it in the background.)
4. If Nano is unavailable, Saring still works: the heuristic runs, and the
   cloud deep-check button is offered. The demo video should show both paths.

### Firebase setup (required for AI)

See **`FIREBASE_SETUP.md`** — create a project, enable AI Logic (Gemini
Developer API), create a Web app, copy the config into a local `.env`
(see `.env.example`), register the App Check debug token. **No real
config, key, or URL is in this repo** — `src/config.js` is a placeholder
and the app shows a banner until it is filled in.

## Samples (one click each)

1. **Fake XRP airdrop** — `airdrop.whitelist-xarnan.app` → dangerous (known domain)
2. **Fake AML score check** — `checkwallet.digital` → dangerous (known domain)
3. **Fake governance vote** — `governance-nockchain.icu` → dangerous (known domain)
4. **Safe: coffee with a friend** — no links, no requests → safe

## Project layout

```
index.html            UI shell (single page)
src/main.js           UI wiring only — no AI calls here
src/ai.js             ALL Firebase AI Logic calls (getAI, getGenerativeModel, mode)
src/rules.js          local heuristic + known-drainer seed list + samples
src/firebase.js       App / App Check / Auth / Firestore / Remote Config init
src/config.js         PLACEHOLDER firebaseConfig (env vars) + Remote Config defaults
src/styles.css        dark theme, responsive
test/rules.test.mjs   heuristic + JSON-parse tests
FIREBASE_SETUP.md     step-by-step Firebase project setup
vercel.json           static deploy (npm run build -> dist/)
```

## Judging mapping

- **Technological Implementation** — hybrid inference is the core, not a
  bolt-on: privacy routing, `initializeDeviceModel()` on the check click,
  structured JSON output with robust parsing + fallback, SDK-reported
  inference source on every result.
- **Design** — one paste → one verdict card (colour + score bar + reasons +
  next steps), Bahasa Indonesia primary with EN toggle, mobile-responsive.
- **Potential Impact** — scam DMs are a daily, real harm in Indonesia and
  in crypto communities; the tool works offline, free, and privately.
- **Quality of the Idea** — the hybrid split is justified by privacy:
  the most sensitive input (your private chats) is exactly what should
  stay on-device.

## Safety notes

- Saring **never** asks for a wallet connection, a seed phrase, or a
  signature. It only *detects* those requests as red flags.
- A "safe" verdict is not a guarantee — new scams appear daily. When in
  doubt, verify through the project's official site (type the address
  yourself) and never share a seed phrase.
- The drainer-domain seed list is a starting point, not a blocklist
  service. It was seeded from domains verified live in Nov 2026.

## License

Apache-2.0 — see `LICENSE`.
