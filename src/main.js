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
import { analyseMessage, checkDeviceAvailability, ON_DEVICE_MAX_CHARS, CLOUD_MAX_CHARS } from "./ai.js";
import { initFirebase, isFirebaseReady, saveVerdictToFirestore, getRemoteValues } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const els = {
  input: $("input"), checkBtn: $("checkBtn"), cloudBtn: $("cloudBtn"), status: $("status"),
  resultCard: $("resultCard"), sourceBadge: $("sourceBadge"), sourceNote: $("sourceNote"),
  scoreNum: $("scoreNum"), scoreFill: $("scoreFill"), verdictTitle: $("verdictTitle"),
  reasons: $("reasons"), flags: $("flags"), todo: $("todo"),
  charCount: $("charCount"), samples: $("samples"), history: $("history"),
  configBanner: $("configBanner"), langToggle: $("langToggle"),
  firestoreOptIn: $("firestoreOptIn"), saveRawOptIn: $("saveRawOptIn"),
};

const I18N = {
  id: {
    tagline: "Tempel pesan mencurigakan — dapatkan putusan dalam hitungan detik. Pesanmu tidak keluar dari perangkat, kecuali kamu yang meminta pemeriksaan cloud.",
    checkTitle: "Periksa pesan", checkSub: "WhatsApp, Telegram, DM, atau pengumuman airdrop — Bahasa Indonesia atau English.",
    pPrivate: "Private — on-device only", pBalanced: "Balanced — on-device, cloud if unsure", pCloud: "Cloud — deep check",
    pasteLabel: "Tempel pesan di sini", checkBtn: "Periksa di perangkat →", cloudBtn: "☁️ Minta pemeriksaan cloud",
    why: "Kenapa?", flags: "Tanda bahaya", todo: "Yang harus dilakukan", copy: "Salin hasil", clear: "Bersihkan",
    historyTitle: "Riwayat (di perangkat ini saja)", firestoreOptIn: "Simpan juga ke Firestore (hanya hash teks, bukan isi pesan)",
    saveRawOptIn: "Simpan isi pesan ke Firestore juga (opsional, default mati)", historyEmpty: "Belum ada pemeriksaan.",
    howTitle: "Cara kerja hybrid",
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
    tooLongDevice: (n) => `Pesan ${n} karakter — terlalu panjang untuk on-device (~${ON_DEVICE_MAX_CHARS}). Gunakan pemeriksaan cloud.`,
    knownDrainer: "Domain penipu yang sudah dikenal terdeteksi — putusan langsung berbahaya, tanpa AI.",
    aiUnavailable: "AI on-device tidak tersedia di browser ini (butuh Chrome desktop 139+ + flag Prompt API + unduhan model). Coba pemeriksaan cloud, atau periksa lewat aturan lokal di atas.",
    aiError: "Pemeriksaan AI gagal. Hasil aturan lokal ditampilkan di bawah.",
    noConfig: "Firebase belum dikonfigurasi — hasil aturan lokal saja.",
    savedLocal: "Disimpan lokal.",
    copied: "Hasil disalin.",
  },
  en: {
    tagline: "Paste a suspicious message — get a verdict in seconds. Your text never leaves the device unless you ask for a cloud check.",
    checkTitle: "Check a message", checkSub: "WhatsApp, Telegram, DM, or an airdrop announcement — Bahasa Indonesia or English.",
    pPrivate: "Private — on-device only", pBalanced: "Balanced — on-device, cloud if unsure", pCloud: "Cloud — deep check",
    pasteLabel: "Paste the message here", checkBtn: "Check on-device →", cloudBtn: "☁️ Ask cloud for a deep check",
    why: "Why?", flags: "Red flags", todo: "What to do next", copy: "Copy result", clear: "Clear",
    historyTitle: "History (on this device only)", firestoreOptIn: "Also save to Firestore (text hash only, not the message)",
    saveRawOptIn: "Also save the message text to Firestore (optional, off by default)", historyEmpty: "No checks yet.",
    howTitle: "How hybrid works",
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
    tooLongDevice: (n) => `Message is ${n} characters — too long for on-device (~${ON_DEVICE_MAX_CHARS}). Use the cloud check.`,
    knownDrainer: "Known drainer domain detected — dangerous verdict immediately, no AI needed.",
    aiUnavailable: "On-device AI is not available in this browser (needs Chrome desktop 139+ + Prompt API flag + model download). Try the cloud check, or rely on the local rules above.",
    aiError: "AI check failed. Local-rules result shown below.",
    noConfig: "Firebase is not configured — local-rules result only.",
    savedLocal: "Saved locally.",
    copied: "Result copied.",
  },
};

let lang = "id";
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
  els.langToggle.textContent = lang === "id" ? "EN / ID" : "ID / EN";
  updateCharCount();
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
  els.sourceBadge.className = `badge ${result.source === "cloud" ? "cloud" : "on-device"}`;
  els.sourceNote.textContent = sourceNote;
  els.scoreNum.textContent = result.score;
  els.scoreFill.style.width = `${result.score}%`;
  els.scoreFill.style.background =
    result.verdict === "dangerous" ? "var(--red)" : result.verdict === "suspicious" ? "var(--amber)" : "var(--green)";
  els.verdictTitle.textContent = t(result.verdict);
  els.reasons.innerHTML = result.reasons.map((r) => `<li></li>`).join("");
  [...els.reasons.children].forEach((li, i) => (li.textContent = result.reasons[i]));
  els.flags.innerHTML = result.redFlags.length
    ? result.redFlags.map(() => `<li></li>`).join("")
    : `<li>—</li>`;
  if (result.redFlags.length) [...els.flags.children].forEach((li, i) => (li.textContent = result.redFlags[i]));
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

async function runCheck(path) {
  const text = els.input.value.trim();
  if (!text) { els.status.textContent = t("needText"); return; }
  lastText = text;
  const remote = getRemoteValues();
  const heuristic = heuristicCheck(text);

  // Known drainer domain: decisive, no AI call needed at all.
  if (heuristic.knownDomain) {
    els.status.textContent = t("knownDrainer");
    const result = { verdict: "dangerous", score: heuristic.score, reasons: heuristic.redFlags, redFlags: heuristic.redFlags, whatToDo: defaultWhatToDo("dangerous"), source: "heuristic" };
    renderResult(result, { sourceLabel: "🛡️ Local rules • known drainer", sourceNote: t("knownDrainer") });
    els.cloudBtn.classList.add("hidden");
    addToHistory(text, result);
    return;
  }

  // Privacy routing.
  const effectivePath = path === "cloud" ? "cloud" : privacy === "cloud" ? "cloud" : "on-device";
  const maxChars = effectivePath === "cloud" ? remote.cloud_max_chars || CLOUD_MAX_CHARS : remote.on_device_max_chars || ON_DEVICE_MAX_CHARS;
  if (text.length > maxChars) {
    els.status.textContent = t("tooLongDevice", text.length);
    if (effectivePath !== "cloud") { els.cloudBtn.classList.remove("hidden"); }
    // Still show the heuristic result so the user is never left empty-handed.
    renderResult({ ...combineResults(heuristic, null), source: "heuristic" }, { sourceLabel: "🛡️ Local rules only", sourceNote: t("tooLongDevice", text.length) });
    return;
  }

  if (!isFirebaseReady()) {
    els.status.textContent = t("noConfig");
    renderResult({ ...combineResults(heuristic, null), source: "heuristic" }, { sourceLabel: "🛡️ Local rules only", sourceNote: t("noConfig") });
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
      sourceNote: aiResult.sourceReported
        ? (aiResult.source === "cloud" ? "Path reported by the Firebase AI Logic SDK." : "Path reported by the Firebase AI Logic SDK — text never left this device.")
        : (aiResult.source === "cloud" ? "Mode requested: only_in_cloud (SDK did not report a path)." : "Mode requested: only_on_device (SDK did not report a path) — text never left this device."),
    });
    // Balanced mode: if on-device was unsure, offer the cloud deep check.
    els.cloudBtn.classList.toggle("hidden", !(privacy === "balanced" && effectivePath === "on-device" && combined.verdict === "suspicious"));
    if (privacy === "cloud") els.cloudBtn.classList.add("hidden");
    addToHistory(text, combined);
    if (els.firestoreOptIn.checked) {
      try { await saveVerdictToFirestore({ text, verdict: combined.verdict, score: combined.score, source: combined.source, saveRawText: els.saveRawOptIn.checked }); } catch (e) { console.warn("Firestore save failed:", e?.message || e); }
    }
    els.status.textContent = t("savedLocal");
  } catch (e) {
    console.warn("AI check failed:", e);
    els.status.textContent = (e?.message || "").includes("on-device") || (e?.message || "").includes("not available") ? t("aiUnavailable") : t("aiError");
    renderResult({ ...combineResults(heuristic, null), source: "heuristic" }, { sourceLabel: "🛡️ Local rules only", sourceNote: t("aiError") });
    els.cloudBtn.classList.remove("hidden");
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
    btn.addEventListener("click", () => { els.input.value = SAMPLES[i].text; updateCharCount(); runCheck("on-device"); });
  });

  els.input.addEventListener("input", updateCharCount);
  els.checkBtn.addEventListener("click", () => runCheck(privacy === "cloud" ? "cloud" : "on-device"));
  els.cloudBtn.addEventListener("click", () => runCheck("cloud"));
  els.langToggle.addEventListener("click", () => { lang = lang === "id" ? "en" : "id"; applyLang(); renderHistory(); });
  document.querySelectorAll("[data-privacy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      privacy = btn.dataset.privacy;
      document.querySelectorAll("[data-privacy]").forEach((b) => b.classList.toggle("active", b === btn));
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
