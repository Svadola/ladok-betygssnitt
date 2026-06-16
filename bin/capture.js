#!/usr/bin/env node
// Öppnar en synlig webbläsare mot Ladok. Du loggar in som vanligt; skriptet
// spelar in alla JSON-svar från Ladoks API medan du klickar runt och sparar dem
// i data/captures/. Sparar även din session (cookies) i data/ladok-session.json
// så att CLI-verktyget kan återanvända den utan ny inloggning.
import { chromium } from "playwright";
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  appendFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const capDir = join(root, "data", "captures");
const sessionFile = join(root, "data", "ladok-session.json");
const logFile = join(capDir, "_log.txt");
mkdirSync(capDir, { recursive: true });

const START = "https://student.ladok.se/student/app/studentwebb/";
const PROXY_RE = /\/student\/proxy\/\d+\//;
// Nyckelord som tyder på att ett svar innehåller betyg/resultat.
const GRADE_HINT = /betygsgrad|"betyg"|"kod":"[ABCDE]"|resultat/i;

function sanitize(url) {
  const after = url.split("/student/proxy/")[1] || url;
  return after.replace(/[?#].*$/, "").replace(/[^a-z0-9]+/gi, "_").slice(0, 90);
}

function log(line) {
  console.log(line);
  appendFileSync(logFile, line + "\n");
}

const browser = await chromium.launch({ headless: false });
const context = existsSync(sessionFile)
  ? await browser.newContext({ storageState: sessionFile })
  : await browser.newContext();
const page = await context.newPage();

let n = 0;
const seen = new Set();

page.on("response", async (res) => {
  try {
    const url = res.url();
    if (!PROXY_RE.test(url)) return;
    if (res.request().method() !== "GET") return;
    if (res.status() !== 200) return;
    const key = url.split("?")[0];
    if (seen.has(key)) return; // spara bara första av varje endpoint
    let body;
    try {
      body = await res.json();
    } catch {
      return;
    }
    seen.add(key);
    const raw = JSON.stringify(body);
    const looksLikeGrades = GRADE_HINT.test(raw);
    const name = `${String(++n).padStart(3, "0")}_${sanitize(url)}.json`;
    writeFileSync(
      join(capDir, name),
      JSON.stringify({ url, capturedAt: new Date().toISOString(), body }, null, 2)
    );
    log(`${looksLikeGrades ? "★ BETYG? " : "          "}${name}  ←  ${url}`);
  } catch {}
});

// Spara sessionen löpande så CLI-verktyget kan återanvända den.
async function saveSession() {
  try {
    await context.storageState({ path: sessionFile });
  } catch {}
}
const sessionTimer = setInterval(saveSession, 15000);

await page.goto(START);

log("");
log("════════════════════════════════════════════════════════════");
log(" Logga in i webbläsaren som just öppnades.");
log(" Klicka dig sedan till dina RESULTAT / betyg (t.ex. menyn");
log(' "Results" eller "My studies"). Allt spelas in automatiskt.');
log(" Rader märkta med ★ BETYG? innehåller troligen dina betyg.");
log(" Låt fönstret vara öppet – stäng det när du är klar.");
log("════════════════════════════════════════════════════════════");
log("");

// Avsluta städat när användaren stänger webbläsaren (eller bara fliken).
async function shutdown(why) {
  clearInterval(sessionTimer);
  try {
    await saveSession();
  } catch {}
  log(`\n${why} Sparade ${n} svar i data/captures/.`);
  try {
    await browser.close();
  } catch {}
  process.exit(0);
}
browser.on("disconnected", () => shutdown("Webbläsaren stängdes."));
page.on("close", () => shutdown("Fönstret stängdes."));
context.on("close", () => shutdown("Webbläsaren stängdes."));

// Säkerhetsavslut: häng aldrig kvar längre än 15 min (undviker spökprocesser).
setTimeout(() => shutdown("Tidsgräns nådd (15 min)."), 15 * 60 * 1000);
