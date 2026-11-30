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
on-device with Gemini Nano in Chrome (mode: only_on_device), so the message
never leaves the device. Only when you pick Cloud privacy mode, tap
"Ask cloud for a deep check", or the text is too long for Nano's ~9,216-token
window (~12,000 characters), does it fall back to cloud Gemini
(only_in_cloud) for a deeper verdict.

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
  + `getGenerativeModel(service, { mode })` with `InferenceMode.ONLY_ON_DEVICE`
  (Private mode) and `InferenceMode.ONLY_IN_CLOUD` (Cloud mode / "Ask cloud"
  button). `inCloudParams` carries the model (gemini-3.5-flash-lite) and
  `generationConfig: { responseMimeType: "application/json" }` — top-level
  generationConfig is ignored by the SDK in hybrid mode.
- On-device: single-turn text generation, structured JSON output
  {verdict, score, reasons, redFlags, whatToDo}. Chrome desktop 139+,
  Prompt API flag, one-time model download, started on the Check-button
  gesture via `initializeDeviceModel()`.
- Cloud: same prompt, deeper check, used only on explicit user choice
  (Cloud privacy mode or "Ask cloud" button) or for long text.
- The routing decision (length, privacy mode, online status, Nano availability)
  is shown to the user with a one-line reason — the hybrid split is
  privacy-driven, not just length-driven.
- Verified live 2026-11-30 21:40 WIB: Cloud mode returned a real
  "Cloud • Gemini" verdict — support-impersonation message 90/100 Dangerous,
  coffee message 0/100 Safe. On-device Nano could not be demonstrated in the
  cloud test browser (Prompt API not available there); it is shown in the
  video via the code and the UI, and runs on Chrome desktop 139+ with the
  Prompt API flag.

## Links
- Live demo: https://saring-ai.vercel.app/
- Repo: https://github.com/Velt89/saring (public, Apache-2.0; latest pushed
  commit 9f1cb77 "Fix live AI path: surface real Firebase error,
  inCloudParams generationConfig, OTP/support-impersonation rules + honest
  AI-unavailable fallback")
- Demo video (≤3 min, YouTube, English subtitles): RECORDED — file at
  ~/workspace/firebase-hybrid-ai/saring-demo-video.mp4, 106s, 1280x720,
  verified frame-by-frame (title card, AML 100 Dangerous, Cloud • Gemini
  90 Dangerous, coffee 0 Safe, code, recap). NOT yet uploaded to YouTube.

## Video script (≤3 min, ~150 sec) — matches the recorded video
0:00-0:12 — Title card: problem — scam DMs in Indonesia; private chats
shouldn't have to leave your device to be checked.
0:12-0:40 — Live site: tap the "Fake AML score check" sample, Check.
Known drainer domain (checkwallet.digital) → 100/100 Dangerous, instantly,
no AI call ("Local rules • known drainer").
0:40-1:10 — Switch to Cloud mode, paste the support-impersonation message
("Hello, this is customer support… reply with your verification code within
24 hours…"). Check → "Cloud • Gemini" badge, 90/100 Dangerous, reasons
shown (OTP request, suspension threat, support impersonation).
1:10-1:30 — Same Cloud mode, coffee message → "Cloud • Gemini", 0/100 Safe.
Show the privacy selector (Private / Balanced / Cloud).
1:30-2:00 — Code: src/ai.js — getGenerativeModel with mode, ONLY_ON_DEVICE
vs ONLY_IN_CLOUD. On-device = Gemini Nano on Chrome desktop 139+ with the
Prompt API flag; text never leaves the device. (Live Nano verdict could not
be shown in the recording browser — no Prompt API there — so the on-device
path is shown via code + UI, honestly.)
2:00-2:20 — Recap: local rules first, on-device private, cloud deeper.
End card: live URL https://saring-ai.vercel.app/ + repo
https://github.com/Velt89/saring.

## Verification status (2026-11-30)
- [x] Repo created (Velt89/saring, public) and pushed — commit 9f1cb77
- [x] Vercel deployed: project saring-ai, team velt4, https://saring-ai.vercel.app/
  (dashboard import; the Vercel connector kept 403-ing on team scope, so the
  dashboard route was used. Project name saring-ai because saring.vercel.app
  is taken by an unrelated French news app.)
- [x] Live test: "Firebase config not set" banner gone; fake-AML sample
  100 Dangerous via local rules.
- [x] Cloud badge verified live 21:40 WIB: Cloud • Gemini, scam 90 Dangerous,
  coffee 0 Safe. Root cause of the earlier failure found and fixed the same
  evening: App Check enforcement was ON for AI Logic with no valid token in
  production (401 "Firebase App Check token is invalid"); enforcement is now
  Unenforced for AI Logic only (Firebase auto-enforces again Jan 21, 2027 —
  a reCAPTCHA setup is needed before then for a released app).
- [ ] On-device badge NOT verified live — cloud test browser has no Prompt
  API. Needs a real Chrome desktop 139+ with the flag + model download.
- [ ] firestore.rules NOT yet pasted in Firebase Console → Firestore → Rules
  → Publish (rules file is in the repo; currently deny-all in the console).
- [ ] Demo video: recording in progress; then upload to YouTube (public),
  paste link + repo + demo URL into Devpost, submit.

## Remaining manual steps (before submit)
1. Paste firestore.rules in Firebase Console → Firestore → Rules → Publish.
2. Upload demo video to YouTube (public, English captions/subtitles),
   paste link into Devpost.
3. Submit on Devpost (platform: Web/Chrome) before Dec 1, 2026 05:00 WIB.
