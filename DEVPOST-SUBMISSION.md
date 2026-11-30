# Saring — Devpost submission draft (DRAFT, not submitted)

Hackathon: #BuildHybridAI 2026 — https://firebasehybridaihackathon.devpost.com/
Deadline: Dec 1, 2026 05:00 WIB (Nov 30, 17:00 ET)
Platform: Web (Chrome) — Best Web/Chrome App + Grand Prize

## Title
Saring — private scam-message screener

## Tagline (one line)
Paste a DM, get a verdict — on your device first, in the cloud only if you ask.

## Description (for the Devpost form)
Saring screens WhatsApp / Telegram / DM messages for scams without sending
your private chats to the cloud by default.

Paste a message in Bahasa Indonesia or English. A local heuristic runs
first: known drainer domains and seed-phrase / wallet-connect / fake-AML /
fake-governance patterns are flagged immediately, with no AI call. Then
Firebase AI Logic hybrid inference takes over — short, private text runs
on-device with Gemini Nano in Chrome (mode: only_on_device / prefer_on_device),
so the message never leaves the device. Only when you tap "Ask cloud for a
deep check", or the text is too long for Nano's ~9,216-token window, does it
fall back to cloud Gemini (only_in_cloud) for a deeper verdict.

Every result shows a clear badge — "On-device • Gemini Nano" or
"Cloud • Gemini" — plus a verdict (Safe / Suspicious / Dangerous), a 0–100
score, reasons, red flags, and what to do next. History is opt-in only and
stored in Firestore via anonymous Auth; raw private text is never saved
unless you explicitly opt in.

Built with: Firebase AI Logic (hybrid inference), App Check, Anonymous
Authentication, Cloud Firestore, Remote Config-ready thresholds.
All AI inference goes through Firebase AI Logic — no other model API is called.

## How hybrid inference is used (judging: Technological Implementation)
- `src/ai.js` — the ONLY place AI is called. `getAI(app, { backend: new GoogleAIBackend() })`
  + `getGenerativeModel(service, { mode })` with `InferenceMode.ONLY_ON_DEVICE`,
  `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`.
- On-device: single-turn text generation, structured JSON output
  {verdict, score, reasons, redFlags, whatToDo}.
- Cloud: same prompt, deeper check, used only on explicit user tap / long text.
- The routing decision (length, privacy mode, online status, Nano availability)
  is shown to the user with a one-line reason — the hybrid split is
  privacy-driven, not just length-driven.

## Links (fill in after deploy — DO NOT submit with blanks)
- Live demo: [Vercel URL — pending Vercel team re-auth]
- Repo: https://github.com/Velt89/saring — PENDING: user must create empty public repo first (Muse GitHub App cannot create repos, 403)
- Demo video (≤3 min, YouTube, English subtitles): [pending — record after live demo works]

## Video script (≤3 min, ~150 sec)
0:00-0:15 — Problem: scam DMs in Indonesia, private chats shouldn't go to a server.
0:15-0:45 — Paste the fake AML sample, hit Check. Show "Berbahaya, 100" + On-device badge.
0:45-1:15 — Paste a safe message, show Safe verdict. Show privacy selector (Private / Balanced / Cloud).
1:15-2:00 — Tap "Ask cloud" on an uncertain message, show Cloud badge + deeper reasons.
2:00-2:30 — Show the code: src/ai.js getGenerativeModel with mode, Firebase console (AI Logic enabled).
2:30-3:00 — Recap: on-device = private/fast/free/offline, cloud = deeper/long. End with live URL + repo.

## Remaining manual steps (before submit)
1. User: create empty public repo Velt89/saring on github.com/new, grant Muse GitHub App access → push.
2. User: re-authorise Vercel team access (Settings → Connectors → Vercel) → create project `saring`, set VITE_FIREBASE_* env vars, deploy. Fallback if Vercel stays blocked: GitHub Pages from dist/, or Firebase Hosting.
3. Paste firestore.rules in Firebase Console → Firestore → Rules → Publish.
4. Live test: banner gone, fake-AML verdict, on-device badge (Chrome 139+, flag chrome://flags/#prompt-api-for-gemini-nano-multimodal-input, Nano downloaded), cloud badge on "Ask cloud".
5. Record video, upload to YouTube (public), paste link + repo + demo URL into Devpost, submit.
