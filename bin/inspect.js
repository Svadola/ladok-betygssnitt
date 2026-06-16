#!/usr/bin/env node
// Hjälpverktyg: skriver ut en översikt av strukturen i data/resultat.json så vi
// kan se vilka fältnamn Ladok använder och finjustera uttolkningen vid behov.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(__dirname, "..", "data", "resultat.json");
const json = JSON.parse(readFileSync(file, "utf8"));

const keyCounts = new Map();
function walk(node, depth, path) {
  if (depth > 12 || !node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    walk(node[0], depth, path + "[]");
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    keyCounts.set(k, (keyCounts.get(k) || 0) + 1);
    if (v && typeof v === "object") walk(v, depth + 1, `${path}.${k}`);
  }
}
walk(json, 0, "$");

console.log("Vanligaste fältnamnen i svaret:\n");
const sorted = [...keyCounts.entries()].sort((a, b) => b[1] - a[1]);
for (const [k, c] of sorted.slice(0, 60)) {
  console.log(`  ${String(c).padStart(4)}  ${k}`);
}
console.log(`\nTotalt ${sorted.length} unika fältnamn.`);
