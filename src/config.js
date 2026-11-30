// Saring — Firebase configuration.
// ---------------------------------------------------------------------------
// PLACEHOLDER ONLY. There is no real Firebase project in this repo yet.
// Fill these in from your own Firebase project (see FIREBASE_SETUP.md) via
// a local `.env` file (see `.env.example`) or by editing the object below.
// NEVER commit real keys: `.env` is git-ignored.
//
// Required fields (all from Firebase console > Project settings > Your apps):
//   apiKey, authDomain, projectId, storageBucket,
//   messagingSenderId, appId, measurementId (optional)
// ---------------------------------------------------------------------------

const env = (typeof import.meta !== "undefined" && import.meta.env) || {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: env.VITE_FIREBASE_APP_ID || "",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "",
};

/** True when the minimum fields needed to initialise Firebase are present. */
export const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

/** Optional cloud-model override (blank = SDK default). */
export const cloudModelOverride = env.VITE_CLOUD_MODEL || "";

/** reCAPTCHA v3 site key for App Check (blank = App Check skipped, see firebase.js). */
export const recaptchaSiteKey = env.VITE_RECAPTCHA_SITE_KEY || "";

/**
 * App Check debug token (local dev ONLY — never commit, never ship to prod).
 * Accepts either name: VITE_APPCHECK_DEBUG_TOKEN (Vite-exposed) or
 * FIREBASE_APPCHECK_DEBUG_TOKEN (plain .env name). When set, firebase.js
 * assigns it to self.FIREBASE_APPCHECK_DEBUG_TOKEN before App Check init.
 * Register the token in the console (Security > App Check > Manage debug
 * tokens) — see FIREBASE_SETUP.md §4. Leave blank in production; use the
 * reCAPTCHA v3 provider there instead.
 */
export const appCheckDebugToken =
  env.VITE_APPCHECK_DEBUG_TOKEN || env.FIREBASE_APPCHECK_DEBUG_TOKEN || "";

/**
 * Remote-Config-ready defaults. These are the local fallback values used
 * until Remote Config is fetched (see firebase.js). An operator can change
 * them in the Firebase console without redeploying, once Remote Config is
 * enabled for this project.
 */
export const remoteDefaults = {
  on_device_max_chars: 12000, // ~ Gemini Nano's ~9,216-token window, with room for prompt + JSON
  cloud_max_chars: 120000, // hard cap even for cloud, to keep free-tier usage small
  cloud_model: cloudModelOverride, // blank = SDK default model
  min_cloud_score_for_dangerous: 70,
  samples_enabled: true,
};
