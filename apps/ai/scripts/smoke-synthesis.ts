/**
 * Live smoke test for the GLM synthesis agent (task 2.4 verification).
 * Requires ZHIPU_API_KEY — reads apps/ai/.dev.vars. Run manually:
 *   bun run scripts/smoke-synthesis.ts
 * Not part of the automated suite (costs real tokens, needs network).
 */
import { readFileSync } from "node:fs";
import { synthesisAgent } from "../src/synthesis";

// Minimal .dev.vars loader (avoid a dotenv dependency for one script).
for (const line of readFileSync(
  new URL("../.dev.vars", import.meta.url).pathname,
  "utf8"
).split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    continue;
  }
  const eq = trimmed.indexOf("=");
  if (eq > 0) {
    process.env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
  }
}

// Synthesis contract expectations (minor_units/100 → cash 4500000 =
// Rp45.000, qris 780000 = Rp7.800, total Rp52.800).
const INDONESIAN = /penjualan/i;
const RUP_TOTAL = /Rp52\.800/;
const RUP_CASH = /Rp45\.000/;
const RUP_QRIS = /Rp7\.800/;
const RAW_MINOR = /\b(5280000|4500000|780000)\b/;

async function main() {
  const prompt = `Pertanyaan pemilik: "Berapa penjualan hari ini?"

Data dari tools (minor_units, zona waktu Asia/Jakarta):
{"tool":"sales_summary","period":"today","orders":12,"revenue_by_payment_method":{"cash":4500000,"qris":780000},"tax_minor_units":0,"service_charge_minor_units":0}

Jawab pertanyaan pemilik berdasarkan data itu.`;

  console.log("--- calling zai/glm-5.3-flash ---");
  const result = await synthesisAgent.generate(prompt);
  const text = result.text;
  console.log("--- response ---");
  console.log(text);

  // Assertions on the synthesis contract. Expected math: minor_units/100
  // → cash 4500000 = Rp45.000, qris 780000 = Rp7.800, total Rp52.800.
  const checks = {
    indonesian: INDONESIAN.test(text),
    "rupiah-formatted":
      RUP_TOTAL.test(text) && RUP_CASH.test(text) && RUP_QRIS.test(text),
    "no-raw-minor-units": !RAW_MINOR.test(text),
  };
  let failed = false;
  for (const [name, ok] of Object.entries(checks)) {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
    if (!ok) {
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(
    "SMOKE FAILED:",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
});
