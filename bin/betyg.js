#!/usr/bin/env node
// Hämtar alla dina kursbetyg från Ladok via din sparade session och räknar
// ut betygssnittet. Kräver att du först kört `npm run capture` och loggat in.
import { request } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  LADOK_ACCEPT,
  PROXY,
  extractKurslista,
  extractSlutbetyg,
  betygssnitt,
} from "../lib/ladok.js";
import { login, probeLoggedIn } from "../lib/login.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const sessionFile = join(root, "data", "ladok-session.json");
mkdirSync(join(root, "data"), { recursive: true });

let ctx;

function newCtx() {
  return request.newContext({
    storageState: existsSync(sessionFile) ? sessionFile : undefined,
    extraHTTPHeaders: { accept: LADOK_ACCEPT, "x-requested-with": "XMLHttpRequest" },
  });
}

// Säkerställer en inloggad kontext: testa sparad session, annars logga in.
async function ensureSession() {
  ctx = await newCtx();
  if (existsSync(sessionFile)) {
    const me = await probeLoggedIn(ctx);
    if (me) return me;
    console.error("Sparad session har gått ut – öppnar inloggning…");
    await ctx.dispose();
  } else {
    console.error("Ingen sparad session – öppnar inloggning…");
  }
  const me = await login(sessionFile); // öppnar webbläsare, sparar session, stänger själv
  ctx = await newCtx(); // ladda om med den nya sessionen
  return me;
}

async function getJson(url) {
  const res = await ctx.get(url);
  if (!res.ok()) throw new Error(`${res.status()} på ${url}`);
  return res.json();
}

async function main() {
  // 1) Vem är jag? (loggar in vid behov)
  const me = await ensureSession();
  const studentUID = me.Uid;
  console.error(`Inloggad som: ${me.Fornamn} ${me.Efternamn}`);

  // 2) Alla kursdeltaganden
  const delt = await getJson(
    `${PROXY}/studiedeltagande/internal/tillfallesdeltagande/kurstillfallesdeltagande/student/${studentUID}`
  );
  const kurslista = extractKurslista(delt);
  console.error(`Hittade ${kurslista.length} kurser. Hämtar betyg…`);

  // 3) Slutbetyg per kurs
  const kurser = [];
  for (const k of kurslista) {
    try {
      const info = await getJson(
        `${PROXY}/resultat/internal/studentenskurser/egenkursinformation/student/${studentUID}/kursUID/${k.kursUID}`
      );
      const b = extractSlutbetyg(info);
      kurser.push({
        kod: k.kod,
        namn: k.namn,
        hp: b?.hp ?? k.hp,
        grade: b?.grade ?? null,
        scaleKod: b?.scaleKod ?? null,
        datum: b?.datum ?? null,
      });
      process.stderr.write(b?.grade ? "." : "·");
    } catch (e) {
      process.stderr.write("x");
    }
  }
  process.stderr.write("\n");

  // Spara rådata
  writeFileSync(join(root, "data", "betyg.json"), JSON.stringify(kurser, null, 2));

  skrivUt(kurser);
  await ctx.dispose();
}

function skrivUt(kurser) {
  const betygsatta = kurser
    .filter((k) => k.grade)
    .sort((a, b) => (a.datum || "").localeCompare(b.datum || ""));

  const w = Math.max(20, ...betygsatta.map((k) => (k.namn || "").length));
  console.log("\nKurs" + " ".repeat(w - 1) + "hp   betyg   datum");
  console.log("─".repeat(w + 26));
  for (const k of betygsatta) {
    const namn = (k.namn || k.kod || "").slice(0, w).padEnd(w);
    const hp = String(k.hp ?? "").padStart(5);
    const betyg = String(k.grade).padStart(5);
    const datum = (k.datum || "").padStart(12);
    console.log(`${namn} ${hp}  ${betyg}   ${datum}`);
  }

  const r = betygssnitt(betygsatta);
  console.log("─".repeat(w + 26));
  console.log(`\n  BETYGSSNITT (A–F, poängviktat):  ${r.snitt?.toFixed(2) ?? "–"}`);
  console.log(
    `  Baserat på ${r.antal} kurser med A–E-betyg, totalt ${r.hp} hp.`
  );

  const pf = betygsatta.filter((k) => !["A", "B", "C", "D", "E"].includes(k.grade));
  if (pf.length)
    console.log(
      `  (${pf.length} kurser med P/G eller annan skala räknas inte in i snittet.)`
    );
  console.log("");
}

main().catch((e) => {
  console.error("\nFel:", e.message);
  process.exit(1);
});
