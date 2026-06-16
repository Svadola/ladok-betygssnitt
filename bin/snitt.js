#!/usr/bin/env node
// Huvudverktyg: läser data/resultat.json (eller hämtar via request.txt om JSON
// saknas), plockar ut kursresultat och skriver ut betygssnitt.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { extractResults, computeAverage, SCALES } from "../lib/extract.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const dataFile = join(root, "data", "resultat.json");

if (!existsSync(dataFile)) {
  console.error(`Hittar inte ${dataFile}.`);
  console.error("Kör först:  npm run fetch   (med din request.txt på plats)");
  process.exit(1);
}

const json = JSON.parse(readFileSync(dataFile, "utf8"));
const results = extractResults(json);

if (results.length === 0) {
  console.error(
    "Hittade inga kursresultat i JSON:en. Kör `npm run inspect` så tittar vi på strukturen."
  );
  process.exit(1);
}

function fmt(n, d = 0) {
  return n == null ? "–" : Number(n).toFixed(d);
}

// Tabell över alla resultat
const rows = results
  .slice()
  .sort((a, b) => (a.name || "").localeCompare(b.name || "", "sv"));

const nameW = Math.max(20, ...rows.map((r) => (r.name || r.code || "").length));
console.log("\nKursresultat\n" + "─".repeat(nameW + 22));
for (const r of rows) {
  const label = (r.name || r.code || "(okänd kurs)").slice(0, nameW).padEnd(nameW);
  const hp = (r.credits != null ? `${fmt(r.credits, 1)} hp` : "").padStart(8);
  const betyg = (r.grade || "").padStart(4);
  console.log(`${label}  ${hp}  ${betyg}`);
}

// Snitt per skala
console.log("\nBetygssnitt");
console.log("─".repeat(nameW + 22));

const af = computeAverage(results, { scale: "AF" });
if (af.counted.length > 0) {
  console.log(
    `A–F  (A=5 … E=1):  ${fmt(af.average, 2)}   ` +
      `(${af.counted.length} kurser, ${fmt(af.totalCredits, 1)} hp, poängviktat)`
  );
}

const siffer = computeAverage(results, { scale: "SIFFER" });
if (siffer.counted.length > 0) {
  console.log(
    `3–5:               ${fmt(siffer.average, 2)}   ` +
      `(${siffer.counted.length} kurser, ${fmt(siffer.totalCredits, 1)} hp)`
  );
}

// Räkna ihop godkänt/icke-numeriskt separat
const ugCount = results.filter((r) => ["G", "VG"].includes(r.grade)).length;
if (ugCount > 0) {
  const vg = results.filter((r) => r.grade === "VG").length;
  console.log(
    `U/G/VG:            ${vg}/${ugCount} VG   (räknas ej in i A–F-snittet)`
  );
}

const failed = results.filter((r) => r.failed);
if (failed.length > 0) {
  console.log(`\nUnderkända (ej medräknade): ${failed.length}`);
}

console.log("");
