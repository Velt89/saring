// Saring — Firebase init: App, App Check, Auth (anonymous), Firestore, Remote Config.
// ---------------------------------------------------------------------------
// All Firebase products used by the app are initialised here, once.
// If firebaseConfig is missing (see src/config.js), every helper degrades
// gracefully: the app still runs, the heuristic pre-check still works, and
// the UI shows a "Firebase config not set" banner instead of crashing.
// ---------------------------------------------------------------------------

import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore, collection, addDoc, serverTimestamp } from "firebase/firestore";
import { getRemoteConfig, fetchAndActivate, getString, getNumber, getBoolean } from "firebase/remote-config";
import { firebaseConfig, hasFirebaseConfig, recaptchaSiteKey, appCheckDebugToken, remoteDefaults } from "./config.js";

let app = null;
let auth = null;
let db = null;
let remoteConfig = null;
let remoteValues = { ...remoteDefaults };
let authReady = null;

export function isFirebaseReady() {
  return hasFirebaseConfig && app !== null;
}

export function getFirebaseApp() {
  if (!app) throw new Error("firebase-not-configured");
  return app;
}

export function getRemoteValues() {
  return remoteValues;
}

/** Initialise Firebase. Safe to call when config is missing (no-op + warning). */
export function initFirebase() {
  if (!hasFirebaseConfig) {
    console.warn("[Saring] Firebase config not set — add it in src/config.js (see FIREBASE_SETUP.md). Heuristic check still works; AI + Firestore are disabled.");
    return null;
  }
  if (app) return app;
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);

  // --- App Check (required for Firebase AI Logic) ---
  // Local dev: setting self.FIREBASE_APPCHECK_DEBUG_TOKEN = true makes the
  // SDK print a debug token in the console. Register that token in the
  // Firebase console (Security > App Check > Apps > Manage debug tokens)
  // — do NOT hardcode a real token in this repo.
  try {
    if (typeof window !== "undefined" && window.location.hostname === "localhost") {
      // Prefer an explicit debug token from env (see src/config.js); fall
      // back to `true` so the SDK prints a token to register in the console.
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = appCheckDebugToken || true;
    }
    if (recaptchaSiteKey) {
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } else {
      console.warn("[Saring] VITE_RECAPTCHA_SITE_KEY not set — App Check skipped. Cloud AI calls may be rejected while App Check enforcement is on; see FIREBASE_SETUP.md.");
    }
  } catch (e) {
    console.warn("[Saring] App Check init failed (non-fatal in dev):", e?.message || e);
  }

  // --- Auth: anonymous sign-in (no email / password, no user data) ---
  // NOTE: onAuthStateChanged fires once immediately with the CURRENT user
  // (null on a cold load) and again after sign-in completes. Resolving on
  // the FIRST event (the old code) meant authReady could resolve null while
  // anonymous sign-in was still in flight — a Firestore write issued in
  // that window ran with request.auth == null and was rejected by the
  // rules, silently. So: resolve only once a non-null user arrives; if
  // sign-in itself fails, resolve null (saves then fail closed at the
  // rule, and main.js reports it instead of pretending it worked).
  auth = getAuth(app);
  authReady = new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        unsub();
        resolve(user);
      }
      // Initial null event while sign-in is in flight: keep waiting.
    });
    signInAnonymously(auth).catch((e) => {
      console.warn("[Saring] Anonymous sign-in failed:", e?.message || e);
      unsub();
      resolve(null);
    });
  });

  // --- Firestore (used ONLY when the user opts in to history) ---
  db = getFirestore(app);

  // --- Remote Config (thresholds / model name; local defaults apply until fetched) ---
  try {
    remoteConfig = getRemoteConfig(app);
    remoteConfig.settings = { minimumFetchIntervalMillis: 3600000 };
    remoteConfig.defaultConfig = {
      on_device_max_chars: String(remoteDefaults.on_device_max_chars),
      cloud_max_chars: String(remoteDefaults.cloud_max_chars),
      cloud_model: remoteDefaults.cloud_model || "",
      min_cloud_score_for_dangerous: String(remoteDefaults.min_cloud_score_for_dangerous),
      samples_enabled: remoteDefaults.samples_enabled,
    };
    fetchAndActivate(remoteConfig)
      .then(() => {
        remoteValues = {
          on_device_max_chars: getNumber(remoteConfig, "on_device_max_chars") || remoteDefaults.on_device_max_chars,
          cloud_max_chars: getNumber(remoteConfig, "cloud_max_chars") || remoteDefaults.cloud_max_chars,
          cloud_model: getString(remoteConfig, "cloud_model") || "",
          min_cloud_score_for_dangerous: getNumber(remoteConfig, "min_cloud_score_for_dangerous") || remoteDefaults.min_cloud_score_for_dangerous,
          samples_enabled: getBoolean(remoteConfig, "samples_enabled"),
        };
      })
      .catch((e) => console.warn("[Saring] Remote Config fetch failed, using local defaults:", e?.message || e));
  } catch (e) {
    console.warn("[Saring] Remote Config init failed, using local defaults:", e?.message || e);
  }

  return app;
}

export async function waitForAuth() {
  return authReady || null;
}

/** SHA-256 hex of text (for Firestore history: store a hash, never raw text). */
export async function sha256Hex(text) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return `fallback-${(h >>> 0).toString(16)}`;
  }
}

/**
 * Save a verdict to Firestore — ONLY when the user opted in (toggle on).
 * Stores the text HASH, never the raw message, unless `saveRawText` is
 * separately opted in. Returns the doc id or null.
 */
export async function saveVerdictToFirestore({ text, verdict, score, source, lang, saveRawText }) {
  if (!db) return null;
  await waitForAuth();
  const doc = {
    textHash: await sha256Hex(text),
    text: saveRawText ? text.slice(0, 4000) : null,
    verdict,
    score,
    source,
    lang: lang || "id",
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, "reports"), doc);
  return ref.id;
}
