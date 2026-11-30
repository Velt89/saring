// Saring — UI wiring. No AI calls here: all inference is in src/ai.js.
// Flow per check:
//   1. Local heuristic (src/rules.js) — instant, no network, no AI.
//      A known drainer domain => dangerous immediately.
//   2. Firebase AI Logic, on-device first (privacy mode decides the mode).
//      Cloud runs ONLY on an explicit user tap, or in "Cloud" privacy mode.
//   3. Combine: the heuristic can only raise danger, never lower it.
//   4. History stays in localStorage unless Firestore opt-in is on.
import "./styles.css";
import { heuristicCheck, combineResults, SAMPLES, defaultWhatToDo } from "./rules.js";
import { analyseMessage, checkDeviceAvailability, describeAiError, ON_DEVICE_MAX_CHARS, CLOUD_MAX_CHARS } from "./ai.js";
import { initFirebase, isFirebaseReady, saveVerdictToFirestore, getRemoteValues } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const els = {
  input: $("input"), checkBtn: $("checkBtn"), cloudBtn: $("cloudBtn"), status: $("status"),
  resultCard: $("resultCard"), sourceBadge: $("sourceBadge"), sourceNote: $("sourceNote"),
  scoreNum: $("scoreNum"), scoreFill: $("scoreFill"), verdictTitle: $("verdictTitle"),
  reasons: $("reasons"), flags: $("flags"), todo: $("todo"),
  whyHeading: $("whyHeading"), flagsHeading: $("flagsHeading"),
  charCount: $("charCount"), samples: $("samples"), history: $("history"),
  configBanner: $("configBanner"), langToggle: $("langToggle"),
  firestoreOptIn: $("firestoreOptIn"), saveRawOptIn: $("saveRawOptIn"),
};

const I18N = {
  id: {
    tagline: "Tempel pesan mencurigakan — dapatkan putusan dalam hitungan detik. Pesanmu tidak keluar dari perangkat, kecuali kamu yang meminta pemeriksaan cloud.",
    checkTitle: "Periksa pesan", checkSub: "WhatsApp, Telegram, DM, atau pengumuman airdrop — Bahasa Indonesia atau English.",
    pPrivate: "Private — on-device only", pBalanced: "Balanced — on-device, cloud if unsure", pCloud: "Cloud — deep check",
    pasteLabel: "Tempel pesan di sini", checkBtn: "Periksa di perangkat →", checkBtnCloud: "Periksa di cloud →", cloudBtn: "☁️ Minta pemeriksaan cloud",
    limitNote: "On-device: maks ~12.000 karakter. Lebih panjang → cloud.",
    why: "Kenapa?", flags: "Tanda bahaya", todo: "Yang harus dilakukan", copy: "Salin hasil", clear: "Bersihkan",
    historyTitle: "Riwayat (di perangkat ini saja)", firestoreOptIn: "Simpan juga ke Firestore (hanya hash teks, bukan isi pesan)",
    saveRawOptIn: "Simpan isi pesan ke Firestore juga (opsional, default mati)", historyEmpty: "Belum ada pemeriksaan.",
    howTitle: "Cara kerja hybrid",
    howDeviceTitle: "🔒 On-device — Gemini Nano", howCloudTitle: "☁️ Cloud — Gemini", howRulesTitle: "🛡️ Aturan lokal dulu",
    inputPlaceholder: "Contoh: Selamat! Anda memenangkan airdrop… hubungkan dompet Anda di…",
    howDevice: "Pesan pendek diperiksa langsung di Chrome (desktop, v139+). Privat, cepat, gratis, dan tetap jalan offline. Teks tidak pernah keluar dari perangkat.",
    howCloud: "Pesan panjang, rumit, atau saat kamu menekan “Minta pemeriksaan cloud”. Analisis lebih dalam, tapi teks dikirim ke cloud — hanya atas izinmu.",
    howRules: "Sebelum AI, Saring mencocokkan domain penipu yang sudah terverifikasi (mis. situs airdrop / AML palsu). Domain yang dikenal = langsung berbahaya, tanpa perlu AI.",
    howNote: "Semua inferensi AI lewat Firebase AI Logic. Tidak ada panggilan ke API AI lain.",
    footer: "Saring tidak pernah meminta dompet, seed phrase, atau tanda tangan. Kalau ada pesan yang memintanya — itu penipuan. Dibangun untuk #BuildHybridAI 2026.",
    safe: "✅ Aman", suspicious: "⚠️ Mencurigakan", dangerous: "🛑 Berbahaya",
    chars: (n) => `${n.toLocaleString("id-ID")} karakter`,
    checkingDevice: "Memeriksa di perangkat (Gemini Nano)… teks tidak keluar dari perangkat.",
    checkingCloud: "Memeriksa di cloud (Gemini)…",
    needText: "Tempel dulu pesan yang mau diperiksa.",
    tooLongDevice: (n, max) => `Pesan ${n} karakter — terlalu panjang untuk on-device (~${max}). Gunakan pemeriksaan cloud.`,
    savedFirestore: "tersimpan di Firestore",
    saveFirestoreFailed: "gagal menyimpan ke Firestore (lihat konsol)",
    knownDrainer: "Domain penipu yang sudah dikenal terdeteksi — putusan langsung berbahaya, tanpa AI.",
    aiUnavailable: "AI on-device tidak tersedia di browser ini (butuh Chrome desktop 139+ + flag Prompt API + unduhan model). Coba pemeriksaan cloud, atau periksa lewat aturan lokal di atas.",
    aiError: "Pemeriksaan AI gagal. Hasil aturan lokal ditampilkan di bawah.",
    aiUnavailableNote: "AI tidak tersedia — hanya aturan lokal, perlakukan dengan hati-hati. Skor rendah dari aturan lokal bukan bukti pesan ini aman.",
    noConfig: "Firebase belum dikonfigurasi — hasil aturan lokal saja.",
    savedLocal: "Disimpan lokal.",
    copied: "Hasil disalin.",
  },
  en: {
    tagline: "Paste a suspicious message — get a verdict in seconds. Your text never leaves the device unless you ask for a cloud check.",
    checkTitle: "Check a message", checkSub: "WhatsApp, Telegram, DM, or an airdrop announcement — Bahasa Indonesia or English.",
    pPrivate: "Private — on-device only", pBalanced: "Balanced — on-device, cloud if unsure", pCloud: "Cloud — deep check",
    pasteLabel: "Paste the message here", checkBtn: "Check on-device →", checkBtnCloud: "Check in the cloud →", cloudBtn: "☁️ Ask cloud for a deep check",
    limitNote: "On-device: max ~12,000 characters. Longer text → cloud.",
    why: "Why?", flags: "Red flags", todo: "What to do next", copy: "Copy result", clear: "Clear",
    historyTitle: "History (on this device only)", firestoreOptIn: "Also save to Firestore (text hash only, not the message)",
    saveRawOptIn: "Also save the message text to Firestore (optional, off by default)", historyEmpty: "No checks yet.",
    howTitle: "How hybrid works",
    howDeviceTitle: "🔒 On-device — Gemini Nano", howCloudTitle: "☁️ Cloud — Gemini", howRulesTitle: "🛡️ Local rules first",
    inputPlaceholder: "Example: Congratulations! You won an airdrop… connect your wallet at…",
    howDevice: "Short messages are checked right in Chrome (desktop, v139+). Private, fast, free, and works offline. Text never leaves the device.",
    howCloud: "Long or complex messages, or when you tap “Ask cloud”. Deeper analysis, but text goes to the cloud — only with your permission.",
    howRules: "Before AI, Saring matches verified scammer domains (e.g. fake airdrop / AML sites). A known domain = dangerous immediately, no AI needed.",
    howNote: "All AI inference goes through Firebase AI Logic. No other AI API is called.",
    footer: "Saring never asks for a wallet, seed phrase, or signature. If a message asks for one — it's a scam. Built for #BuildHybridAI 2026.",
    safe: "✅ Safe", suspicious: "⚠️ Suspicious", dangerous: "🛑 Dangerous",
    chars: (n) => `${n.toLocaleString("en-US")} characters`,
    checkingDevice: "Checking on-device (Gemini Nano)… text stays on your device.",
    checkingCloud: "Checking in the cloud (Gemini)…",
    needText: "Paste a message to check first.",
    tooLongDevice: (n, max) => `Message is ${n} characters — too long for on-device (~${max}). Use the cloud check.`,
    savedFirestore: "saved to Firestore",
    saveFirestoreFailed: "Firestore save failed (see console)",
    knownDrainer: "Known drainer domain detected — dangerous verdict immediately, no AI needed.",
    aiUnavailable: "On-device AI is not available in this browser (needs Chrome desktop 139+ + Prompt API flag + model download). Try the cloud check, or rely on the local rules above.",
    aiError: "AI check failed. Local-rules result shown below.",
    aiUnavailableNote: "AI unavailable — local-rules only, treat with caution. A low local score is not proof this message is safe.",
    noConfig: "Firebase is not configured — local-rules result only.",
    savedLocal: "Saved locally.",
    copied: "Result copied.",
  },
};

let lang = "en";
let privacy = "private";
let lastResult = null;
let lastText = "";

const t = (key, ...args) => {
  const v = I18N[lang][key];
  return typeof v === "function" ? v(...args) : v;
};

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (typeof I18N[lang][key] === "string") el.textContent = I18N[lang][key];
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.dataset.i18nPlaceholder;
    if (typeof I18N[lang][key] === "string") el.placeholder = I18N[lang][key];
  });
  els.langToggle.textContent = lang === "id" ? "EN / ID" : "ID / EN";
  updateCharCount();
  updateCheckBtn();
}

/**
 * The main button's label must name the path it actually runs. It used to
 * always read "Check on-device" — including in Cloud mode, where the click
 * sends the text to the cloud. That mislabels the core privacy promise.
 */
function updateCheckBtn() {
  els.checkBtn.textContent = privacy === "cloud" ? t("checkBtnCloud") : t("checkBtn");
}

function updateCharCount() {
  const n = els.input.value.length;
  els.charCount.textContent = t("chars", n);
}

function renderResult(result, { sourceLabel, sourceNote }) {
  lastResult = result;
  els.resultCard.classList.remove("hidden");
  els.resultCard.className = `card verdict ${result.verdict}`;
  els.sourceBadge.textContent = sourceLabel;
  els.sourceBadge.className = `badge ${result.source === "cloud" ? "cloud" : result.source === "on-device" ? "on-device" : "local"}`;
  els.sourceNote.textContent = sourceNote;
  els.scoreNum.textContent = result.score;
  els.scoreFill.style.width = `${result.score}%`;
  els.scoreFill.style.background =
    result.verdict === "dangerous" ? "var(--red)" : result.verdict === "suspicious" ? "var(--amber)" : "var(--green)";
  els.verdictTitle.textContent = t(result.verdict);
  // Reasons and red flags must never show the same bullet twice: drop any
  // red flag that is word-for-word identical to a reason (the AI sometimes
  // echoes its own reasons into redFlags, and the old heuristic returned
  // the same list for both fields).
  const reasons = [...new Set(result.reasons || [])];
  const flags = [...new Set(result.redFlags || [])].filter((f) => !reasons.includes(f));
  // Empty sections are hidden entirely — never render a lone "—" bullet.
  els.whyHeading.classList.toggle("hidden", reasons.length === 0);
  els.reasons.classList.toggle("hidden", reasons.length === 0);
  els.reasons.innerHTML = reasons.map((r) => `<li></li>`).join("");
  [...els.reasons.children].forEach((li, i) => (li.textContent = reasons[i]));
  els.flagsHeading.classList.toggle("hidden", flags.length === 0);
  els.flags.classList.toggle("hidden", flags.length === 0);
  els.flags.innerHTML = flags.map(() => `<li></li>`).join("");
  [...els.flags.children].forEach((li, i) => (li.textContent = flags[i]));
  els.todo.textContent = result.whatToDo || defaultWhatToDo(result.verdict);
  els.resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function addToHistory(text, result) {
  const items = JSON.parse(localStorage.getItem("saring-history") || "[]");
  items.unshift({ at: new Date().toISOString(), verdict: result.verdict, score: result.score, source: result.source, preview: text.slice(0, 80) });
  localStorage.setItem("saring-history", JSON.stringify(items.slice(0, 20)));
  renderHistory();
}

function renderHistory() {
  const items = JSON.parse(localStorage.getItem("saring-history") || "[]");
  if (!items.length) { els.history.innerHTML = `<p class="muted">${t("historyEmpty")}</p>`; return; }
  els.history.innerHTML = items.map((it) => `
    <div class="history-item"><span class="v">${it.verdict.toUpperCase()} ${it.score}/100</span>
    · ${it.source} · ${new Date(it.at).toLocaleString(lang === "id" ? "id-ID" : "en-GB")}<br/>
    <span class="muted"></span></div>`).join("");
  [...els.history.querySelectorAll(".history-item .muted")].forEach((el, i) => (el.textContent = items[i].preview));
}

/**
 * Honest AI-unavailable fallback. A local-rules result with no AI behind
 * it is "uncertain", not "safe": if the heuristic found nothing (score 0),
 * the verdict becomes "suspicious" at a floor of 30 with an explicit
 * warning, instead of a confident 0/100 "Aman/Safe". Scores/verdicts that
 * already flag danger are left untouched.
 */
function aiUnavailableResult(heuristic, note) {
  const base = { ...combineResults(heuristic, null), source: "heuristic" };
  if (base.verdict === "safe") {
    return {
      ...base,
      verdict: "suspicious",
      score: Math.max(base.score, 30),
      reasons: [note, ...base.reasons],
      whatToDo: defaultWhatToDo("suspicious"),
    };
  }
  return { ...base, reasons: [note, ...base.reasons] };
}

/**
 * Opt-in Firestore save, attempted for EVERY result (not just AI successes
 * — the old code only saved on the AI-success path, so a known-drainer or
 * fallback verdict was never saved even with the toggle on). Returns
 * "saved" / "failed" / null (toggle off), and reports the outcome in the
 * status line — a failed save used to be swallowed by console.warn while
 * the status claimed "Disimpan lokal" (saved), which hid the failure.
 */
async function maybeSaveToFirestore(text, result) {
  if (!els.firestoreOptIn.checked) return null;
  try {
    const id = await saveVerdictToFirestore({
      text, verdict: result.verdict, score: result.score, source: result.source,
      lang, saveRawText: els.saveRawOptIn.checked,
    });
    return id ? "saved" : "failed";
  } catch (e) {
    console.warn("Firestore save failed:", e?.message || e);
    return "failed";
  }
}

async function reportSave(text, result, baseStatus) {
  let status = baseStatus;
  if (els.firestoreOptIn.checked) {
    const outcome = await maybeSaveToFirestore(text, result);
    status += outcome === "saved" ? ` — ${t("savedFirestore")}` : ` — ${t("saveFirestoreFailed")}`;
  }
  els.status.textContent = status;
}

async function runCheck(path) {
  const text = els.input.value.trim();
  if (!text) { els.status.textContent = t("needText"); return; }
  lastText = text;
  const remote = getRemoteValues();
  const heuristic = heuristicCheck(text);

  // Known drainer domain: decisive, no AI call needed at all.
  if (heuristic.knownDomain) {
    const result = { verdict: "dangerous", score: heuristic.score, reasons: heuristic.reasons, redFlags: heuristic.redFlags, whatToDo: defaultWhatToDo("dangerous"), source: "heuristic" };
    renderResult(result, { sourceLabel: "🛡️ Local rules • known drainer", sourceNote: t("knownDrainer") });
    els.cloudBtn.classList.add("hidden");
    addToHistory(text, result);
    await reportSave(text, result, t("knownDrainer"));
    return;
  }

  // Privacy routing.
  const effectivePath = path === "cloud" ? "cloud" : privacy === "cloud" ? "cloud" : "on-device";
  const maxChars = effectivePath === "cloud" ? remote.cloud_max_chars || CLOUD_MAX_CHARS : remote.on_device_max_chars || ON_DEVICE_MAX_CHARS;
  if (text.length > maxChars) {
    // Too long for this path: show the HONEST fallback, not a confident
    // local-rules verdict. The old code rendered combineResults() directly
    // here, so a long scam message with no heuristic hit showed a confident
    // 0/100 "Safe" with no AI behind it — the exact false-negative class
    // aiUnavailableResult exists to prevent.
    const fallback = aiUnavailableResult(heuristic, t("aiUnavailableNote"));
    renderResult(fallback, { sourceLabel: "🛡️ Local rules only", sourceNote: `${t("tooLongDevice", text.length, maxChars)} — ${t("aiUnavailableNote")}` });
    if (effectivePath !== "cloud") { els.cloudBtn.classList.remove("hidden"); }
    addToHistory(text, fallback);
    await reportSave(text, fallback, t("tooLongDevice", text.length, maxChars));
    return;
  }

  if (!isFirebaseReady()) {
    const fallback = aiUnavailableResult(heuristic, t("aiUnavailableNote"));
    renderResult(fallback, { sourceLabel: "🛡️ Local rules only", sourceNote: `${t("noConfig")} — ${t("aiUnavailableNote")}` });
    addToHistory(text, fallback);
    await reportSave(text, fallback, t("noConfig"));
    return;
  }

  els.checkBtn.disabled = true;
  els.cloudBtn.disabled = true;
  els.status.textContent = effectivePath === "cloud" ? t("checkingCloud") : t("checkingDevice");
  try {
    const aiResult = await analyseMessage(text, effectivePath, lang);
    const combined = combineResults(heuristic, aiResult);
    combined.source = aiResult.source;
    renderResult(combined, {
      sourceLabel: aiResult.source === "cloud" ? "Cloud • Gemini" : "On-device • Gemini Nano",
      // No debug note here: the old code wrote "Path reported by the
      // Firebase AI Logic SDK." under the verdict on cloud cards (and its
      // on-device variant). The badge already says where it ran.
      sourceNote: "",
    });
    // Offer the cloud deep check after ANY suspicious on-device verdict
    // (Private or Balanced) — the old condition only offered it in Balanced
    // mode, so a Private-mode user had no way to escalate after an
    // on-device verdict, despite the UI promising an "Ask cloud" tap.
    els.cloudBtn.classList.toggle("hidden", !(effectivePath === "on-device" && combined.verdict === "suspicious"));
    addToHistory(text, combined);
    await reportSave(text, combined, t("savedLocal"));
  } catch (e) {
    // Surface the REAL Firebase error (code + message) in the console and
    // in the UI note — never just the generic "Pemeriksaan AI gagal".
    // Reproduced 2026-11-30: fetch-error — [401 Unauthorized] Firebase App
    // Check token is invalid (App Check enforcement on, no valid token in
    // production). The message below is whatever Firebase returns at
    // runtime; it is not hardcoded.
    const err = describeAiError(e);
    console.error("[Saring] AI check failed:", err.code, err.message, e);
    const detail = err.text.length > 220 ? `${err.text.slice(0, 220)}…` : err.text;
    const baseStatus = (e?.message || "").includes("on-device") || (e?.message || "").includes("not available")
      ? `${t("aiUnavailable")} (${detail})`
      : `${t("aiError")} (${detail})`;
    const fallback = aiUnavailableResult(heuristic, t("aiUnavailableNote"));
    renderResult(fallback, { sourceLabel: "🛡️ Local rules only", sourceNote: `${t("aiError")} (${detail}) — ${t("aiUnavailableNote")}` });
    els.cloudBtn.classList.remove("hidden");
    addToHistory(text, fallback);
    await reportSave(text, fallback, baseStatus);
  } finally {
    els.checkBtn.disabled = false;
    els.cloudBtn.disabled = false;
  }
}

function init() {
  initFirebase();
  if (!isFirebaseReady()) els.configBanner.classList.remove("hidden");
  applyLang();
  renderHistory();
  updateCharCount();

  // Samples (one click fills the box + runs the check).
  els.samples.innerHTML = SAMPLES.map((s) => `<button type="button" data-sample="${s.id}"></button>`).join("");
  [...els.samples.children].forEach((btn, i) => {
    btn.textContent = SAMPLES[i].label;
    // Respect the user's privacy mode — the old code always forced
    // on-device, so a sample click in Cloud mode silently ignored it.
    btn.addEventListener("click", () => { els.input.value = SAMPLES[i].text; updateCharCount(); runCheck(privacy === "cloud" ? "cloud" : "on-device"); });
  });

  els.input.addEventListener("input", updateCharCount);
  els.checkBtn.addEventListener("click", () => runCheck(privacy === "cloud" ? "cloud" : "on-device"));
  els.cloudBtn.addEventListener("click", () => runCheck("cloud"));
  els.langToggle.addEventListener("click", () => { lang = lang === "id" ? "en" : "id"; applyLang(); renderHistory(); });
  document.querySelectorAll("[data-privacy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      privacy = btn.dataset.privacy;
      document.querySelectorAll("[data-privacy]").forEach((b) => b.classList.toggle("active", b === btn));
      updateCheckBtn();
    });
  });
  $("copyBtn").addEventListener("click", async () => {
    if (!lastResult) return;
    const lines = [`Saring — ${lastResult.verdict.toUpperCase()} ${lastResult.score}/100 (${lastResult.source})`, "", "Reasons:", ...lastResult.reasons.map((r) => `- ${r}`), "", "Red flags:", ...(lastResult.redFlags.length ? lastResult.redFlags.map((r) => `- ${r}`) : ["- none"]), "", `Next step: ${lastResult.whatToDo}`];
    await navigator.clipboard.writeText(lines.join("\n"));
    els.status.textContent = t("copied");
  });
  $("clearBtn").addEventListener("click", () => { els.input.value = ""; updateCharCount(); els.resultCard.classList.add("hidden"); els.cloudBtn.classList.add("hidden"); els.status.textContent = ""; });

  // Surface on-device availability early (informational only).
  checkDeviceAvailability().then((v) => console.log("[Saring] Gemini Nano availability:", v));
}

init();
