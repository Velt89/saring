// Saring — heuristic + JSON-parse tests (Node, no Firebase needed).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { heuristicCheck, combineResults, SAMPLES } from "../src/rules.js";
import { parseVerdict } from "../src/ai.js";

// NOTE: src/ai.js imports firebase/ai + ./firebase.js, which import
// firebase/app etc. Those are ESM-safe to import in Node (no browser APIs
// run at import time), but analyseMessage itself needs a browser + config.

test("sample 1 — fake XRP airdrop (known domain) is dangerous", () => {
  const h = heuristicCheck(SAMPLES[0].text);
  assert.equal(h.knownDomain, "airdrop.whitelist-xarnan.app");
  assert.equal(h.verdictHint, "dangerous");
});

test("sample 2 — fake AML check (known domain) is dangerous", () => {
  const h = heuristicCheck(SAMPLES[1].text);
  assert.equal(h.knownDomain, "checkwallet.digital");
  assert.equal(h.verdictHint, "dangerous");
});

test("sample 3 — fake governance vote (known domain) is dangerous", () => {
  const h = heuristicCheck(SAMPLES[2].text);
  assert.equal(h.knownDomain, "governance-nockchain.icu");
  assert.equal(h.verdictHint, "dangerous");
});

test("sample 4 — safe coffee message is safe", () => {
  const h = heuristicCheck(SAMPLES[3].text);
  assert.equal(h.score, 0);
  assert.equal(h.verdictHint, "safe");
});

test("support-impersonation + verification-code request is dangerous even with no AI (live false negative, 2026-11-30)", () => {
  const h = heuristicCheck(
    "Hello, this is customer support. Your account has unusual activity. Please reply with your verification code within 24 hours to avoid suspension.",
  );
  assert.ok(h.score >= 70, `expected >= 70, got ${h.score}`);
  assert.equal(h.verdictHint, "dangerous");
  assert.ok(h.redFlags.some((f) => /verification code/i.test(f)));
  assert.ok(h.redFlags.some((f) => /suspension|unusual activity/i.test(f)));
});

test("plain OTP notification without a reply/send request does not over-trigger", () => {
  const h = heuristicCheck("Your verification code is 123456. Do not share it with anyone.");
  assert.equal(h.score, 0);
  assert.equal(h.verdictHint, "safe");
});

test("emoji + normal link does not trigger the homoglyph flag (2026-12-01 audit)", () => {
  const h = heuristicCheck("Hi! See https://example.com for details 😀");
  assert.equal(h.score, 0);
  assert.equal(h.verdictHint, "safe");
  assert.ok(!h.redFlags.some((f) => /homoglyph/i.test(f)));
});

test("em-dash next to a domain does not trigger the homoglyph flag", () => {
  const h = heuristicCheck("Read the update — see example.com for details.");
  assert.equal(h.score, 0);
  assert.ok(!h.redFlags.some((f) => /homoglyph/i.test(f)));
});

test("built-in samples carry no spurious homoglyph flag (em-dash / ellipsis in sample text)", () => {
  for (const s of SAMPLES) {
    const h = heuristicCheck(s.text);
    assert.ok(!h.redFlags.some((f) => /homoglyph/i.test(f)), `${s.id} has a spurious homoglyph flag`);
  }
});

test("Cyrillic look-alike domain token still triggers the homoglyph flag", () => {
  // U+0430 Cyrillic small letter a as the first letter of the domain.
  const h = heuristicCheck("Claim now at \u0430irdrop.whitelist-xarnan.app before it ends");
  assert.ok(h.redFlags.some((f) => /homoglyph/i.test(f)));
  assert.ok(h.score >= 25);
});

test("seed-phrase request without a known domain still scores high", () => {
  const h = heuristicCheck("Hi, to restore your wallet please send me your 12-word seed phrase.");
  assert.ok(h.score >= 40);
  assert.ok(h.redFlags.some((f) => /seed phrase/i.test(f)));
});

test("heuristic can only raise danger, never lower it", () => {
  const h = heuristicCheck(SAMPLES[0].text);
  const combined = combineResults(h, { verdict: "safe", score: 10, reasons: ["looks fine"], redFlags: [], whatToDo: "ok" });
  assert.equal(combined.verdict, "dangerous");
  assert.equal(combined.score, 100); // 95 (known domain) + other patterns, capped at 100
});

test("parseVerdict parses clean JSON", () => {
  const out = parseVerdict(JSON.stringify({ verdict: "suspicious", score: 55, reasons: ["urgency"], redFlags: ["free money"], whatToDo: "Verify first." }));
  assert.equal(out.verdict, "suspicious");
  assert.equal(out.score, 55);
});

test("parseVerdict extracts JSON from fences / prose", () => {
  const out = parseVerdict('Here is my analysis:\n```json\n{"verdict":"dangerous","score":88,"reasons":["asks for seed phrase"],"redFlags":["seed phrase"],"whatToDo":"Do not reply."}\n```');
  assert.equal(out.verdict, "dangerous");
  assert.equal(out.score, 88);
});

test("parseVerdict falls back cautiously on non-JSON", () => {
  const out = parseVerdict("This looks like a scam, do not click.");
  assert.equal(out.verdict, "dangerous");
  assert.ok(out._unparsed);
});

test("heuristic reasons and redFlags are distinct lists — no duplicated bullets (2026-12-01 cosmetic fix)", () => {
  const h = heuristicCheck(SAMPLES[1].text); // Fake AML, known drainer
  assert.ok(h.reasons.length > 0, "reasons must not be empty");
  assert.ok(h.redFlags.length > 0, "redFlags must not be empty");
  assert.ok(h.redFlags.some((f) => f.includes("checkwallet.digital")));
  const overlap = h.reasons.filter((r) => h.redFlags.includes(r));
  assert.deepEqual(overlap, [], `reasons/redFlags overlap: ${JSON.stringify(overlap)}`);
  // redFlags are short matched phrases/domains, reasons are explanations
  assert.ok(h.redFlags.every((f) => f.length <= 60), "redFlags must be short labels");
});

test("combineResults keeps heuristic reasons and redFlags distinct, and no-AI result carries reasons", () => {
  const h = heuristicCheck(SAMPLES[1].text);
  const noAi = combineResults(h, null);
  assert.ok(Array.isArray(noAi.reasons) && noAi.reasons.length > 0, "combineResults(h, null) must return a reasons array (fallback spread crashed before this fix)");
  assert.ok(!noAi.reasons.some((r) => noAi.redFlags.includes(r)), "no-AI result must not duplicate reasons into redFlags");
  const combined = combineResults(h, { verdict: "dangerous", score: 90, reasons: ["AI: asks for wallet verification"], redFlags: ["wallet verification"], whatToDo: "Do not click." });
  assert.ok(combined.reasons.some((r) => /AML/i.test(r)), "heuristic explanation survives into combined reasons");
  assert.ok(combined.redFlags.some((f) => f.includes("checkwallet.digital")), "heuristic domain survives into combined redFlags");
  assert.ok(!combined.redFlags.some((f) => /Fake 'AML/i.test(f)), "heuristic explanation sentences must not appear in redFlags");
});

test("safe message has empty redFlags so the card omits the section", () => {
  const h = heuristicCheck(SAMPLES[3].text);
  assert.deepEqual(h.redFlags, []);
  assert.deepEqual(h.reasons, []);
});
