// Exakt uttolkning av Ladoks faktiska JSON (KTH/larosate 29), baserat på de
// inspelade svaren från student.ladok.se.

// A–F (sjugradig). A=5 … E=1. F/Fx = underkänt (räknas ej).
export const AF_POINTS = { A: 5, B: 4, C: 3, D: 2, E: 1 };

// Full Accept-header som studentwebben skickar – krävs för att API:t ska svara JSON.
export const LADOK_ACCEPT =
  "application/vnd.ladok-resultat+json, application/vnd.ladok-studiedeltagande+json, " +
  "application/vnd.ladok-studentinformation+json, application/json";

export const PROXY = "https://student.ladok.se/student/proxy/29";

function namn(benamning) {
  if (!benamning) return null;
  return benamning.sv || benamning.en || Object.values(benamning)[0] || null;
}

// Plockar alla unika kursdeltaganden ur kurstillfallesdeltagande-svaret.
export function extractKurslista(json) {
  const list = [];
  const seen = new Set();
  function walk(n) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const ui = n.Utbildningsinformation;
    if (ui && ui.Utbildningskod && (n.UtbildningUID || n.Uid)) {
      const uid = ui.UtbildningUID || n.UtbildningUID;
      if (uid && !seen.has(uid)) {
        seen.add(uid);
        list.push({
          kursUID: uid,
          kod: ui.Utbildningskod,
          namn: namn(ui.Benamning),
          hp: parseFloat(ui.Omfattningsvarde),
          avklarad: n.Avklarad === true,
        });
      }
    }
    for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
  }
  walk(json);
  return list;
}

// Plockar slutbetyget på kursen ur egenkursinformation-svaret.
// Returnerar { grade, scaleKod, hp, datum } eller null om inget attesterat slutbetyg finns.
export function extractSlutbetyg(egenkursinfo) {
  const versioner = egenkursinfo?.Kursversioner || [];
  let best = null;
  for (const v of versioner) {
    const vk = v.VersionensKurs;
    const res = vk?.ResultatPaUtbildning?.SenastAttesteradeResultat;
    const kod = res?.Betygsgradsobjekt?.Kod;
    if (!kod) continue;
    const datum = res?.Examinationsdatum || null;
    const cand = {
      grade: String(kod).toUpperCase(),
      scaleKod: vk?.Betygsskala?.Kod || null, // t.ex. "AF" eller "PF"
      hp: vk?.Omfattning != null ? parseFloat(vk.Omfattning) : null,
      datum,
    };
    // Vid flera versioner: ta den med senaste examinationsdatum.
    if (!best || (datum && best.datum && datum > best.datum)) best = cand;
    else if (!best.datum) best = cand;
  }
  return best;
}

// Räknar poängviktat A–F-snitt över kurser med sjugradig skala (AF) och betyg A–E.
export function betygssnitt(kurser) {
  let sumP = 0,
    sumHp = 0;
  const med = [];
  for (const k of kurser) {
    if (!k.grade) continue;
    const p = AF_POINTS[k.grade];
    if (p == null) continue; // ej A–E (t.ex. P, F, Fx)
    if (!k.hp || k.hp <= 0) continue;
    sumP += p * k.hp;
    sumHp += k.hp;
    med.push(k);
  }
  return { snitt: sumHp > 0 ? sumP / sumHp : null, hp: sumHp, antal: med.length, med };
}
