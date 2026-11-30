# FIREBASE_SETUP.md — Saring

> Project status (2026-11-30): the Firebase project **saring-hybrid-ai**
> already exists (Spark plan). AI Logic is enabled with the Gemini Developer
> API, Anonymous Auth is enabled, and a Firestore database exists in
> production mode. What remains here is: paste the project's `firebaseConfig`
> into a local-only `.env` (step 3), register the App Check debug token
> (step 4), and publish the Firestore rules in `firestore.rules` (step 5b).
> There is **no real Firebase config, key, or token in this repo** — `.env`
> is git-ignored and must never be committed.

## 1. Create a Firebase project

1. Go to https://console.firebase.google.com/ → **Add project**.
2. Name it e.g. `saring-hybrid-ai`. Google Analytics: **not needed** — skip it.
3. Wait for the project to be created.

## 2. Enable Firebase AI Logic (Gemini Developer API)

1. In the console, go to **AI Services → AI Logic** (or Build → AI Logic).
2. Click **Get started** and follow the guided workflow.
3. When asked for a **Gemini API provider**, choose **Gemini Developer API**
   (free tier, no billing to start). Vertex AI / Agent Platform is optional later.
4. The workflow automatically **enforces App Check for AI Logic** — this is
   expected. Continue through the workflow.

## 3. Register a Web app and copy the config

1. Project settings (⚙️) → **Your apps** → **Web app** (`</>`).
2. Nickname: `saring-web`. (Firebase Hosting: not needed — Vercel serves the site.)
3. Copy the `firebaseConfig` object shown. It looks like:

```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "saring-hybrid-ai.firebaseapp.com",
  projectId: "saring-hybrid-ai",
  storageBucket: "saring-hybrid-ai.firebasestorage.app",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef...",
  measurementId: "G-XXXXXXX" // optional
};
```

4. Put it in a local `.env` (never commit it):

```bash
cp .env.example .env
# fill in VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN,
# VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET,
# VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID
# (VITE_FIREBASE_MEASUREMENT_ID optional)
```

   `src/config.js` reads these `VITE_FIREBASE_*` variables. Alternatively,
   edit the `firebaseConfig` object in `src/config.js` directly — but do
   not commit real values.

## 4. App Check — debug token (local dev)

AI Logic enforces App Check. For localhost:

1. Run the app (`npm run dev`) and open it in Chrome.
2. Open DevTools console. The app sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true`
   on localhost, so the console prints:
   `AppCheck debug token: "123a4567-b89c-12d3-e456-789012345678".`
3. In the console, go to **Security → App Check → Apps** → your web app →
   overflow menu → **Manage debug tokens** → register that token.
4. For production (Vercel), add a real provider: App Check → register a
   **reCAPTCHA v3** site key, then set `VITE_RECAPTCHA_SITE_KEY` in the
   Vercel environment variables (and in local `.env` if you want to test it).
   Without a site key the app logs a warning and skips App Check init —
   cloud AI calls may then be rejected while enforcement is on.
   The debug token is local-dev only: never set `VITE_APPCHECK_DEBUG_TOKEN`
   / `FIREBASE_APPCHECK_DEBUG_TOKEN` in Vercel.

## 5b. Firestore rules — MANUAL STEP (do this before launch)

The database is in production mode, which denies all reads and writes until
rules are published. The app's opt-in history save writes to the `reports`
collection only, and will fail (console warning, no crash) until then.

1. In the console, go to **Firestore Database → Rules**.
2. Paste the contents of `firestore.rules` from this repo and click **Publish**.
3. Rules allow: signed-in (anonymous) users may **create** documents in
   `reports` only, with validated fields (`verdict` in
   safe/suspicious/dangerous, `score` 0–100, `textHash` string, optional
   `text` ≤ 4,000 chars, `source`, `lang`, `createdAt`). No read, update,
   or delete; every other collection is denied.
4. The app only writes when the user opts in, and stores a text hash by
   default — raw text only if the user separately opts in.

## 5. Enable the other products (all in the console)

- **Authentication** → Sign-in method → **Anonymous** → Enable.
  (Saring signs users in anonymously; no email/password is collected.)
- **Firestore Database** → Create database → production mode, region of
  your choice. Rules: publish `firestore.rules` from this repo (see §5b) —
  it opens only `create` on the `reports` collection for authenticated
  (anonymous) users, with field validation; everything else stays denied.
- **Remote Config** (optional) → add these parameters if you want to tune
  without redeploying (local defaults in `src/config.js` apply otherwise):
  `on_device_max_chars` (12000), `cloud_max_chars` (120000),
  `cloud_model` (blank = SDK default), `min_cloud_score_for_dangerous` (70),
  `samples_enabled` (true).

## 6. Verify

```bash
npm run build
npm run dev
```

- The "Firebase config not set" banner should be **gone**.
- Paste a sample (e.g. the fake XRP airdrop) → expect a verdict card with
  an **"On-device • Gemini Nano"** badge (Chrome 139+ + Prompt API flag, see README).
- Tap **"Ask cloud for a deep check"** → expect a **"Cloud • Gemini"** badge.
- If on-device is unavailable, the app says so and offers the cloud path —
  that is the designed fallback, not a bug.

## 7. Deploy (Vercel, optional for the submission)

```bash
vercel --prod   # or import the repo in the Vercel dashboard
```

Set the same `VITE_FIREBASE_*` (and `VITE_RECAPTCHA_SITE_KEY`) variables in
Vercel → Project → Settings → Environment Variables, then redeploy.
`vercel.json` already points the build at `dist/`.
