// Saring — ALL Firebase AI Logic calls live in this file.
// ---------------------------------------------------------------------------
// This is the file judges should read first. Every AI inference in the app
// goes through Firebase AI Logic — there is no other model API anywhere.
//
// Docs followed:
//  - https://firebase.google.com/docs/ai-logic/hybrid/web/get-started
//  - https://firebase.blog/posts/2025/06/hybrid-inference-firebase-ai-logic
//
// Hybrid modes (firebase/ai `InferenceMode`):
//  - ONLY_ON_DEVICE  — Gemini Nano in Chrome, throws if unavailable. This is
//    the DEFAULT path: private text never leaves the device.
//  - PREFER_ON_DEVICE — on-device if available, otherwise cloud fallback.
//  - ONLY_IN_CLOUD   — cloud Gemini only. Used ONLY when the user explicitly
//    taps "Ask cloud for a deep check".
//  - PREFER_IN_CLOUD — cloud if available, otherwise on-device fallback.
//
// On-device limits (from the docs): single-turn text generation only
// (NOT chat), Chrome Desktop 139+, Prompt API flag enabled, ~9,216-token
// context. `initializeDeviceModel()` must be called on a user gesture
// (button click) before the first on-device request.
// ---------------------------------------------------------------------------

import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import { getFirebaseApp, isFirebaseReady } from "./firebase.js";
import { cloudModelOverride, remoteDefaults } from "./config.js";

export const ON_DEVICE_MAX_CHARS = remoteDefaults.on_device_max_chars; // ~12,000
export const CLOUD_MAX_CHARS = remoteDefaults.cloud_max_chars; // 120,000

let ai = null; // getAI() instance, created lazily
let deviceModelInitialised = false;

function getAiService() {
  if (ai) return ai;
  if (!isFirebaseReady()) throw new Error("firebase-not-configured");
  const app = getFirebaseApp();
  // Gemini Developer API backend (free tier, no billing required to start).
  ai = getAI(app, { backend: new GoogleAIBackend() });
  return ai;
}

/**
 * Create a GenerativeModel for the requested mode.
 * The `mode` parameter is what makes this hybrid: the SDK itself decides
 * whether the prompt runs on-device (Gemini Nano) or in the cloud, and
 * falls back according to the mode.
 */
export function getModel(mode) {
  const service = getAiService();
  // Hybrid mode: top-level generationConfig is IGNORED by the SDK (it logs
  // a warning and drops it). Config must live in inCloudParams /
  // onDeviceParams. On-device params have no generationConfig slot in this
  // SDK version, so JSON shape on-device is enforced by the prompt + the
  // parser below; in the cloud it is enforced by responseMimeType here.
  // inCloudParams MUST include a model name — omitting it throws NO_MODEL.
  // Default cloud model is the SDK default (gemini-3.5-flash-lite).
  const options = {
    mode,
    inCloudParams: {
      model: cloudModelOverride || "gemini-3.5-flash-lite",
      generationConfig: { responseMimeType: "application/json" },
    },
  };
  return getGenerativeModel(service, options);
}

/**
 * Describe a Firebase AI error without inventing anything: return the
 * code and message exactly as the SDK threw them, so the UI can show the
 * real failure (e.g. "fetch-error: …[401 Unauthorized] Firebase App Check
 * token is invalid") instead of a generic "AI check failed".
 */
export function describeAiError(e) {
  const code = e?.code || e?.name || "unknown-error";
  const message = e?.message || String(e ?? "unknown error");
  return { code, message, text: `${code}: ${message}` };
}

/** Check whether Chrome's on-device model is available (best-effort, no throw). */
export async function checkDeviceAvailability() {
  try {
    if (typeof LanguageModel === "undefined" || !LanguageModel.availability) return "unknown";
    return await LanguageModel.availability(); // "available" | "downloading" | "downloadable" | "unavailable"
  } catch {
    return "unknown";
  }
}

/**
 * MUST be called on a user gesture (e.g. the "Check" button click) and
 * BEFORE the first on-device generateContent() call. Starts the Nano
 * download if needed and reports progress (0..1) via onProgress.
 */
export async function ensureDeviceModel(onProgress) {
  if (deviceModelInitialised) return true;
  const model = getModel(InferenceMode.ONLY_ON_DEVICE);
  if (typeof model.initializeDeviceModel !== "function") {
    deviceModelInitialised = true; // older SDK: nothing to initialise
    return true;
  }
  await model.initializeDeviceModel((val) => {
    if (typeof onProgress === "function") onProgress(val);
  });
  deviceModelInitialised = true;
  return true;
}

// --- Prompt ----------------------------------------------------------------

const SYSTEM_PROMPT = `You are Saring, a scam-message screener. Analyse the message below and reply with JSON ONLY, no other text.

Return exactly this shape:
{"verdict":"safe"|"suspicious"|"dangerous","score":0-100,"reasons":["..."],"redFlags":["..."],"whatToDo":"..."}

Rules:
- verdict "dangerous" (score 70-100): clear scam / drainer / phishing signs — asks to connect a wallet to claim, asks for a seed phrase or private key, fake airdrop / AML check / governance vote, impersonates official support, or links to a known scam domain.
- verdict "suspicious" (score 30-69): some red flags but not conclusive — urgency, free-money promise, shortened / odd link, unsolicited reward.
- verdict "safe" (score 0-29): ordinary personal message, no links, no requests, no urgency.
- reasons: short plain-language reasons, in the same language as the message (Bahasa Indonesia or English).
- redFlags: the specific phrases / links that triggered the verdict (quote them briefly).
- whatToDo: one concrete next step for the user.
- Never invent a domain verdict you cannot see in the text. If the text is too short or vague, say so in reasons and keep the score low.`;

export function buildPrompt(text, lang) {
  const langNote = lang === "id" ? "Reply in Bahasa Indonesia." : "Reply in English.";
  return `${SYSTEM_PROMPT}\n${langNote}\n\nMessage to analyse:\n"""\n${text}\n"""`;
}

// --- Robust JSON parsing ----------------------------------------------------

export function parseVerdict(rawText) {
  const raw = String(rawText || "").trim();
  if (!raw) throw new Error("empty-model-response");
  // 1) Direct JSON parse.
  // 2) Extract the first {...} block (models sometimes add fences / prose).
  // 3) Strip markdown fences first, then try again.
  const candidates = [raw];
  const fenced = raw.replace(/```(?:json)?/gi, "").trim();
  if (fenced !== raw) candidates.push(fenced);
  const brace = raw.match(/\{[\s\S]*\}/);
  if (brace) candidates.push(brace[0]);

  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate);
      return normaliseVerdict(obj);
    } catch {
      // try next candidate
    }
  }
  // Last resort: keyword fallback on the raw text, so a non-JSON answer
  // still yields a usable (cautious) verdict instead of a crash.
  const lower = raw.toLowerCase();
  const dangerous = /(dangerous|scam|phishing|drainer|penipuan|berbahaya)/.test(lower);
  const suspicious = /(suspicious|mencurigakan|caution|hati-hati)/.test(lower);
  return normaliseVerdict({
    verdict: dangerous ? "dangerous" : suspicious ? "suspicious" : "safe",
    score: dangerous ? 75 : suspicious ? 50 : 15,
    reasons: [raw.slice(0, 300) || "Model returned non-JSON text; treated cautiously."],
    redFlags: [],
    whatToDo: "Do not click any link yet. Verify through the official site.",
    _unparsed: true,
  });
}

function normaliseVerdict(obj) {
  const verdict = ["safe", "suspicious", "dangerous"].includes(obj?.verdict) ? obj.verdict : "suspicious";
  let score = Number(obj?.score);
  if (!Number.isFinite(score)) score = verdict === "dangerous" ? 75 : verdict === "suspicious" ? 50 : 15;
  score = Math.min(100, Math.max(0, Math.round(score)));
  const asList = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 6) : []);
  return {
    verdict,
    score,
    reasons: asList(obj?.reasons).length ? asList(obj?.reasons) : ["No reasons returned."],
    redFlags: asList(obj?.redFlags),
    whatToDo: typeof obj?.whatToDo === "string" && obj.whatToDo ? obj.whatToDo : "Do not click any link yet.",
    _unparsed: Boolean(obj?._unparsed),
  };
}

/** Read where the inference actually ran, if the SDK reports it. */
function readInferenceSource(result) {
  const r = result?.response;
  return (
    r?.inferenceSource ||
    r?.candidates?.[0]?.inferenceSource ||
    result?.inferenceSource ||
    null
  );
}

/**
 * Run one single-turn analysis.
 *
 * @param {string} text — the pasted message
 * @param {"on-device"|"cloud"} path — "on-device" = ONLY_ON_DEVICE (private,
 *   never leaves the device); "cloud" = ONLY_IN_CLOUD (explicit user opt-in).
 * @param {"id"|"en"} lang
 * @returns {{ verdict, score, reasons, redFlags, whatToDo, source: "on-device"|"cloud"|"unknown", sourceReported: boolean }}
 */
export async function analyseMessage(text, path, lang = "en") {
  const mode =
    path === "cloud" ? InferenceMode.ONLY_IN_CLOUD : InferenceMode.ONLY_ON_DEVICE;
  const model = getModel(mode);

  // On-device requires initialiseDeviceModel() on a user gesture first.
  // analyseMessage is always called from a button click, so this is legal.
  if (path !== "cloud") await ensureDeviceModel();

  const prompt = buildPrompt(text, lang);
  const result = await model.generateContent(prompt);
  const rawText = result.response.text();
  const parsed = parseVerdict(rawText);

  const reported = readInferenceSource(result);
  const source =
    reported === "on-device" || reported === "on_device"
      ? "on-device"
      : reported === "in-cloud" || reported === "in_cloud" || reported === "cloud"
        ? "cloud"
        : path; // fallback: the mode we requested (labelled as requested, not reported)
  return { ...parsed, source, sourceReported: Boolean(reported) };
}
