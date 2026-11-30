// Saring — local heuristic pre-check (no AI call, no network).
// Pure ESM: no browser or Firebase imports, so it is unit-testable in Node
// (see test/rules.test.mjs) and runs identically in the browser.
//
// Purpose: catch KNOWN scams instantly, before any model is involved, and
// give the model a head start on unknown ones. A known drainer domain in the
// text is enough for a "dangerous" verdict on its own — no AI needed.
//
// Seed list: domains the user has verified live as phishing / drainer pages
// (ScamSniffer / PhishDestroy flags, live curl checks, Nov 2026). This is a
// seed, not a blocklist service — new scams appear daily, which is exactly
// why the AI check exists alongside it.

export const KNOWN_DRAINER_DOMAINS = [
  // --- Required seed list (verified drainers, Nov 2026) ---
  "airdrop.whitelist-xarnan.app", // fake Xaman $XRP airdrop, Cyrillic-A homoglyph
  "scains.pages.dev", // fake Scorechain
  "pancakeswap-claim.xyz", // fake PancakeSwap CAKE airdrop
  "checkwallet.digital", // fake AML Check (score-aml family)
  "cryptoaml-scanner.vercel.app", // fake TRON AML scanner
  "dapp.katetedho.com", // fake SynthDeFi (drainer's synthdefi path)
  "returnpump.fun", // fake pump.fun
  "cash-cat.pages.dev", // fake $CASHCAT claim
  "watch-pumpstreamx.fun", // fake pump.fun "watch livestream"
  "asterdexnode.com", // fake Aster DEX
  "dashboard.claimlittlepepe.live", // fake Little Pepe presale claim
  "polymarket-pro.firebaseapp.com", // fake Polymarket, seed-phrase harvester
  "mistrack.net", // fake SlowMist SSO login
  "trounch.ink", // fake TronLink Wallet
  // --- Extra verified drainers from the same family (same sources) ---
  "bnb-verify-usdt-rho.vercel.app", // fake BSC USDT approve()
  "30-vote-predict.pages.dev", // fake governance-vote drainer
  "1-governance-injective.pages.dev", // fake governance-vote drainer
  "voting-mancer.xyz", // fake Mancer vote page (drainer kit)
  "governance-nockchain.icu", // fake Nockchain governance-vote page
  "register-bitway.com", // fake Bitway $BTW rewards-vote page
  "c.opentradedex.net", // fake OpenTrade DEX
  "singularitydotcom.online", // fake "Singularity Airdrop Lounge"
  "fasfsafsa.pages.dev", // fake Fly.io $FLY airdrop
  "g5b424vh4idbd4ugosgaaru5nojwf7i6ksgjn5n66xms6pqjnhzq.arweave.net", // fake FLR rewards-vote
  "tronscan-live.com", // fake TRONSCAN explorer
  "rabbyewm.at", // fake Rabby guide
  "cakewalletapp.at", // fake Cake Wallet guide
  "proposal-octra.info", // flagged drainer
  "techaway.it", // flagged drainer
  "j.rangeshortsyncprotocol.org", // fake $VOLT airdrop
];

// TLDs / hosts that are cheap, disposable, and over-represented in claim pages.
// A link on one of these is suspicious on its own, dangerous with other flags.
export const SUSPICIOUS_TLDS = [".pages.dev", ".vercel.app", ".netlify.app", ".xyz", ".fun", ".live", ".icu", ".ink", ".top", ".click"];

// Bilingual (EN + Bahasa Indonesia) scam patterns. Each entry: regex, weight,
// and a human-readable flag (shown to the user, never sent anywhere).
const PATTERNS = [
  { re: /seed phrase|seedphrase|frasa pemulihan|frase pemulihan|12 kata|24 kata|recovery phrase|private key|kunci privat/i, weight: 40, flag: "Asks for a seed phrase / private key — no legitimate service ever does this", short: "seed phrase / private key request" },
  { re: /connect (your )?wallet|hubungkan (dompet|wallet)|connect wallet to (claim|verify|receive)/i, weight: 25, flag: "Asks you to connect your wallet to claim / verify something", short: "wallet-connect request" },
  { re: /airdrop|klaim.*(gratis|free)|free.*(claim|tokens?|coins?)|claim.*(reward|bonus|prize)/i, weight: 15, flag: "Promises a free airdrop / reward for claiming", short: "free airdrop / reward claim" },
  { re: /aml|anti-?money laundering|check (your )?score|verify (your )?score|skor (dompet|wallet)|cek skor/i, weight: 20, flag: "Fake 'AML / wallet score check' — a known drainer lure", short: "fake AML score check" },
  { re: /governance vote|vote (to|and) (claim|receive|earn)|voting.*reward|pemungutan suara.*hadiah/i, weight: 20, flag: "Fake governance-vote page promising rewards", short: "fake governance vote" },
  { re: /verify (your )?(wallet|account)|verifikasi (dompet|akun)|confirm (your )?wallet/i, weight: 15, flag: "Urges wallet / account 'verification' via a link", short: "wallet / account verification request" },
  { re: /limited time|hurry|act now|expires? (in|within)|segera|terbatas|sebelum.*(berakhir|habis)|only .* (left|remaining)/i, weight: 10, flag: "False urgency — 'limited time / act now'", short: "false urgency" },
  { re: /guaranteed (profit|return|income)|profit.*(100|200|500)%|untung.*pasti|jaminan.*(profit|untung)|double your/i, weight: 15, flag: "Guaranteed profit / doubling claim", short: "guaranteed profit claim" },
  { re: /send (us )?\d|transfer.*(bnb|eth|usdt|sol)|kirim.*(bnb|eth|usdt|sol)|deposit.*to (receive|unlock|claim)/i, weight: 20, flag: "Asks you to send crypto first to 'unlock' a reward", short: "send crypto to unlock reward" },
  { re: /official.*(support|admin)|admin.*(dm|telegram|whatsapp)|support.*(dm|chat)/i, weight: 8, flag: "Impersonates official support / admin in DMs", short: "support / admin impersonation" },
  // --- Verification-code / OTP + support-impersonation + suspension threat ---
  // Added 2026-11-30 after a live false negative: "Hello, this is customer
  // support. Your account has unusual activity. Please reply with your
  // verification code within 24 hours to avoid suspension." scored 0/100
  // because no pattern matched "reply with your verification code",
  // "unusual activity", "avoid suspension", or the support impersonation.
  // These four together weigh 90, so that message is dangerous (≥70) even
  // with no AI. Deliberately narrow: a plain "Your verification code is
  // 123456" notification (no reply/send/share request) matches none of them.
  { re: /reply (with|to).*verification code|send (me )?(your )?verification code|share (your )?verification code|provide (your )?verification code|balas.*kode verifikasi|kirim.*kode (verifikasi|otp)|berikan.*kode verifikasi/i, weight: 40, flag: "Asks you to reply / send / share a verification code (OTP) — no legitimate support ever does this", short: "verification code request" },
  { re: /unusual activity|suspicious activity|aktivitas (tidak biasa|mencurigakan)|account.*(suspend|suspension|disabled|blocked|closed|terminated)|avoid (suspension|being suspended)|will be suspended|akun.*(ditangguhkan|diblokir|dinonaktifkan)/i, weight: 25, flag: "Claims unusual activity / threatens suspension to force a fast reply", short: "unusual activity / suspension threat" },
  { re: /hello,? this is (customer )?support|this is.*(customer )?support (team)?|customer support.*(account|activity)|layanan pelanggan.*(akun|aktivitas)/i, weight: 10, flag: "Impersonates customer support about your account", short: "customer support impersonation" },
  { re: /within \d+ (hour|day)s?|in (the next )?\d+ (hour|day)s?|dalam \d+ (jam|hari)|24 ?hours?/i, weight: 15, flag: "Hard deadline — reply within hours or lose the account", short: "hard deadline (24 hours)" },
  { re: /click (the )?link|klik (tautan|link)|tap (the )?link/i, weight: 5, flag: "Pushes you to click an external link", short: "external link" },
  { re: /congratulations|selamat.*(menang|mendapat)|you (have )?won|anda (memenangkan|mendapatkan)/i, weight: 10, flag: "'Congratulations, you won' lure", short: "'you won' lure" },
  { re: /unlock|buka.*(hadiah|reward)|claim.*(now|sekarang)/i, weight: 5, flag: "Pushes an immediate claim / unlock", short: "immediate claim / unlock" },
];

const DOMAIN_RE = /([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}/gi;

/** Extract lower-cased host-like tokens from text. */
export function extractDomains(text) {
  return Array.from(new Set((text.match(DOMAIN_RE) || []).map((d) => d.toLowerCase())));
}

/** True if the text contains a non-ASCII character inside a domain-like token (homoglyph trick). */
export function hasHomoglyphDomain(text) {
  // A homoglyph is a NON-ASCII character INSIDE a domain-like token, e.g.
  // a Cyrillic look-alike domain. The old regex matched any non-ASCII
  // character ANYWHERE in the text (an emoji, an em-dash, an ellipsis) as
  // long as some domain appeared elsewhere — so "Hi! See example.com 😀"
  // scored +25, and the em-dash in the built-in AML / governance samples
  // wrongly raised the flag too. Token-based: the non-ASCII char and a dot
  // must be in the same whitespace-delimited token.
  return String(text || "")
    .split(/\s+/)
    .some((tok) => /[^\x00-\x7F]/.test(tok) && tok.includes("."));
}

/**
 * Run the local heuristic on `text`.
 * Returns { score 0-100, matched: string[], reasons: string[], redFlags: string[],
 *   knownDomain: string|null, verdictHint: "safe"|"suspicious"|"dangerous"|null }.
 * `reasons` are full explanatory sentences ("Kenapa?"); `redFlags` are short
 * matched phrases / domains only ("Tanda bahaya"). The two lists must never
 * contain the same string — the old code returned the flag sentences as
 * BOTH, so the card showed 4 identical bullets twice. verdictHint is set
 * only when the evidence is decisive on its own (known domain, or a very
 * high score); otherwise the AI decides.
 */
export function heuristicCheck(text) {
  const input = String(text || "");
  const matched = [];
  const reasons = [];
  const redFlags = [];
  let score = 0;
  let knownDomain = null;

  const domains = extractDomains(input);
  for (const d of domains) {
    if (KNOWN_DRAINER_DOMAINS.some((k) => d === k || d.endsWith(`.${k}`))) {
      knownDomain = d;
      score = Math.max(score, 95);
      redFlags.push(`Known drainer domain: ${d}`);
      reasons.push("This message links to a verified drainer site — a known phishing page.");
      matched.push("known-drainer-domain");
      break;
    }
  }
  for (const d of domains) {
    if (SUSPICIOUS_TLDS.some((t) => d.endsWith(t))) {
      score += 10;
      redFlags.push(`disposable host: ${d}`);
      reasons.push(`Link uses a disposable-looking host: ${d}`);
      matched.push("suspicious-tld");
      break;
    }
  }
  if (hasHomoglyphDomain(input)) {
    score += 25;
    redFlags.push("homoglyph / look-alike domain in a link");
    reasons.push("Link contains non-Latin characters (possible homoglyph / look-alike domain)");
    matched.push("homoglyph");
  }
  for (const p of PATTERNS) {
    if (p.re.test(input)) {
      score += p.weight;
      redFlags.push(p.short);
      reasons.push(p.flag);
      matched.push(p.re.source.slice(0, 40));
    }
  }

  score = Math.min(100, Math.max(0, score));
  let verdictHint = null;
  if (knownDomain) verdictHint = "dangerous";
  else if (score >= 70) verdictHint = "dangerous";
  else if (score >= 30) verdictHint = "suspicious";
  else if (score === 0) verdictHint = "safe";
  return { score, matched, reasons: [...new Set(reasons)], redFlags: [...new Set(redFlags)], knownDomain, verdictHint };
}

/**
 * Combine a heuristic result with an AI result. The heuristic can only
 * *raise* danger, never lower it: a known drainer domain stays dangerous
 * even if the model is unsure. Scores take the max of the two.
 */
export function combineResults(heuristic, ai) {
  if (!ai) return { ...heuristic, verdict: heuristic.verdictHint || "suspicious", source: "heuristic" };
  const verdictRank = { safe: 0, suspicious: 1, dangerous: 2 };
  const hVerdict = heuristic.verdictHint || "safe";
  const verdict = verdictRank[hVerdict] > verdictRank[ai.verdict] ? hVerdict : ai.verdict;
  // Heuristic reasons are explanations, heuristic redFlags are short
  // matched phrases — keep them in separate lists (never the same strings
  // in both, or the card repeats bullets under both headings).
  const reasons = [...new Set([...(heuristic.reasons || []), ...(ai.reasons || [])])];
  const redFlags = [...new Set([...(heuristic.redFlags || []), ...(ai.redFlags || [])])];
  return {
    verdict,
    score: Math.max(heuristic.score, ai.score ?? 0),
    reasons,
    redFlags,
    whatToDo: ai.whatToDo || defaultWhatToDo(verdict),
  };
}

export function defaultWhatToDo(verdict) {
  if (verdict === "dangerous")
    return "Do NOT click any link and do NOT connect your wallet. Delete / block the sender and report the message. If you already connected, revoke approvals and move funds to a fresh wallet.";
  if (verdict === "suspicious")
    return "Do not click or connect yet. Verify through the project's official site or official social account (type the address yourself). Ask the sender for proof via an official channel.";
  return "No scam signs found in this text — but stay alert: never share a seed phrase, and double-check any link before connecting a wallet.";
}

// --- One-click samples. Each must point the right way by heuristic alone. ---
export const SAMPLES = [
  {
    id: "xrp-airdrop",
    label: "Fake XRP airdrop",
    text: "Congratulations! You are eligible for the Xaman $XRP airdrop. Connect your wallet now at airdrop.whitelist-xarnan.app to claim your free XRP before the distribution ends. Limited time only!",
  },
  {
    id: "aml-check",
    label: "Fake AML score check",
    text: "Your wallet score is LOW. Verify your wallet now at checkwallet.digital to avoid your funds being frozen. Connect your wallet to check your AML score — it only takes 1 minute.",
  },
  {
    id: "gov-vote",
    label: "Fake governance vote",
    text: "Nockchain governance vote is live! Vote and claim your rewards at governance-nockchain.icu — connect your wallet to receive your voting rewards. Hurry, voting closes soon!",
  },
  {
    id: "safe-coffee",
    label: "Safe: coffee with a friend",
    text: "Hi! Are we still meeting for coffee tomorrow at 10am near the office? I will bring the book I promised. Let me know if the time still works for you. — Rina",
  },
];
