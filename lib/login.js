// Interaktiv inloggning: öppnar en synlig webbläsare mot Ladok, väntar tills du
// loggat in (KTH-konto + ev. MFA), sparar sessionen och STÄNGER fönstret själv.
import { chromium } from "playwright";
import { LADOK_ACCEPT, PROXY } from "./ladok.js";

const START = "https://student.ladok.se/student/app/studentwebb/";
const ME = `${PROXY}/studiedeltagande/internal/student/inloggad/som`;

// Returnerar Uid om kontexten är inloggad, annars null.
export async function probeLoggedIn(requestCtx) {
  try {
    const r = await requestCtx.get(ME, { headers: { accept: LADOK_ACCEPT } });
    if (r.ok()) {
      const j = await r.json();
      if (j && j.Uid) return j;
    }
  } catch {}
  return null;
}

export async function login(sessionFile, { timeoutMs = 300000 } = {}) {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(START);

  console.error("\n  → Logga in med ditt KTH-konto i webbläsaren som öppnades.");
  console.error("    (Fönstret stängs automatiskt när du är inne.)\n");

  const deadline = Date.now() + timeoutMs;
  let me = null;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    me = await probeLoggedIn(context.request);
    if (me) break;
  }

  if (me) await context.storageState({ path: sessionFile });
  await browser.close();

  if (!me) throw new Error("Hann inte upptäcka inloggning inom tidsgränsen.");
  return me;
}
