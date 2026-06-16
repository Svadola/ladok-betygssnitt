// Plockar ut kursresultat ur Ladoks JSON-svar. Eftersom den exakta strukturen
// varierar (och inte är publikt dokumenterad) använder vi en defensiv,
// rekursiv heuristik: leta efter "resultat-noder" och dra ut betyg, hp och namn
// ur varje sådan nod. Loggar allt vi hittar så det går att verifiera mot Ladok.

// Betygsskalor -> poäng. null = godkänt-betyg utan numeriskt värde (räknas ej i snitt).
export const SCALES = {
  AF: { A: 5, B: 4, C: 3, D: 2, E: 1, F: null, FX: null, U: null },
  UV: { U: null, G: null, VG: null }, // U/G/VG: räknas inte i A–F-snitt
  SIFFER: { 3: 3, 4: 4, 5: 5, U: null },
};

const AF_CODES = new Set(["A", "B", "C", "D", "E"]);
const FAIL_CODES = new Set(["F", "FX", "U", "UK"]);
const ALL_GRADE_CODES = new Set([
  "A", "B", "C", "D", "E", "F", "FX",
  "U", "G", "VG", "UK",
  "3", "4", "5",
]);

const NAME_KEYS = /^(benamning|namn|titel|name|kursnamn|utbildningnamn)$/i;
const CREDIT_KEYS = /(omfattning|omfattningsvarde|poang|hogskolepoang|hp|credits|antalpoang)/i;
const GRADE_KEYS = /(betygsgrad|betyg|grade|kod)/i;
const DATE_KEYS = /(datum|examinationsdatum|date|rapporteringsdatum)/i;

function isGradeCode(v) {
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string") return false;
  return ALL_GRADE_CODES.has(v.trim().toUpperCase());
}

// Letar i en nods omedelbara (och grunt nästlade) egenskaper efter ett betyg.
function findGrade(node) {
  for (const [k, v] of Object.entries(node)) {
    if (GRADE_KEYS.test(k)) {
      if (isGradeCode(v)) return String(v).trim().toUpperCase();
      if (v && typeof v === "object") {
        // t.ex. Betygsgradsobjekt: { Kod: "A", Benamning: {...} }
        for (const [, vv] of Object.entries(v)) {
          if (isGradeCode(vv)) return String(vv).trim().toUpperCase();
        }
      }
    }
  }
  // Sista utväg: vilken som helst skalär som är en betygskod.
  for (const v of Object.values(node)) {
    if (isGradeCode(v)) return String(v).trim().toUpperCase();
  }
  return null;
}

function findByKey(node, regex, predicate) {
  for (const [k, v] of Object.entries(node)) {
    if (regex.test(k) && predicate(v)) return v;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [kk, vv] of Object.entries(v)) {
        if (regex.test(kk) && predicate(vv)) return vv;
      }
    }
  }
  return null;
}

function findCredits(node) {
  const looksLikeCredits = (v) =>
    typeof v === "number" && v > 0 && v <= 480;
  let c = findByKey(node, CREDIT_KEYS, looksLikeCredits);
  if (c != null) return c;
  // Ibland är hp en sträng "7.5".
  c = findByKey(
    node,
    CREDIT_KEYS,
    (v) => typeof v === "string" && /^\d+([.,]\d+)?$/.test(v)
  );
  return c != null ? parseFloat(String(c).replace(",", ".")) : null;
}

function nameValue(v) {
  // Namn ligger ofta i ett Benamning-objekt med språkkoder: { sv: "...", en: "..." }
  if (typeof v === "string" && v.trim()) return v.trim();
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const sv = v.sv || v.SV || v.en || Object.values(v)[0];
    if (typeof sv === "string" && sv.trim()) return sv.trim();
  }
  return null;
}

function findName(node, depth = 2) {
  for (const [k, v] of Object.entries(node)) {
    // Hoppa över betygs-subträd så vi inte tar betygets benämning ("A") som kursnamn.
    if (GRADE_KEYS.test(k)) continue;
    if (NAME_KEYS.test(k)) {
      const n = nameValue(v);
      if (n) return n;
    }
  }
  if (depth > 0) {
    for (const [k, v] of Object.entries(node)) {
      if (GRADE_KEYS.test(k)) continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const n = findName(v, depth - 1);
        if (n) return n;
      }
    }
  }
  return null;
}

function findCourseCode(node, depth = 1) {
  for (const [k, v] of Object.entries(node)) {
    if (GRADE_KEYS.test(k)) continue;
    if (/^(utbildningskod|kurskod|code|kod)$/i.test(k) && typeof v === "string") {
      // En kurskod ser typiskt ut som t.ex. "1DV701" – inte en betygskod.
      if (!ALL_GRADE_CODES.has(v.trim().toUpperCase()) && /\d/.test(v)) {
        return v.trim();
      }
    }
  }
  if (depth > 0) {
    for (const [k, v] of Object.entries(node)) {
      if (GRADE_KEYS.test(k)) continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const c = findCourseCode(v, depth - 1);
        if (c) return c;
      }
    }
  }
  return null;
}

function scaleFor(grade) {
  if (SCALES.AF[grade] !== undefined) {
    // F/FX finns i AF men även som U i UGVG; särskilj på övriga koder i kursen.
    if (AF_CODES.has(grade)) return "AF";
  }
  if (["G", "VG"].includes(grade)) return "UV";
  if (["3", "4", "5"].includes(grade)) return "SIFFER";
  if (grade === "F" || grade === "FX") return "AF";
  if (grade === "U") return "UV";
  return "AF";
}

// Rekursiv genomgång. Vi betraktar en nod som ett "resultat" om den innehåller
// ett betyg OCH (hp eller namn) i sin närhet, och inte själv bara är en behållare.
export function extractResults(json) {
  const results = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const grade = findGrade(node);
    if (grade) {
      const credits = findCredits(node);
      const name = findName(node);
      const code = findCourseCode(node);
      const date = findByKey(node, DATE_KEYS, (v) => typeof v === "string");
      // Kräv hp eller kurskod – ett rent betygsobjekt ({Kod:"A"}) har inget av det
      // och filtreras därför bort.
      if (credits != null || code) {
        const key = `${code || ""}|${name || ""}|${grade}|${credits || ""}`;
        if (!seen.has(key)) {
          seen.add(key);
          results.push({
            code,
            name,
            grade,
            credits,
            date: date || null,
            scale: scaleFor(grade),
            failed: FAIL_CODES.has(grade),
          });
        }
      }
    }

    for (const v of Object.values(node)) {
      if (v && typeof v === "object") walk(v);
    }
  }

  walk(json);
  return results;
}

export function computeAverage(results, { scale = "AF", includeFailed = false } = {}) {
  const map = SCALES[scale];
  let sumPoints = 0;
  let sumCredits = 0;
  const counted = [];
  for (const r of results) {
    if (r.scale !== scale) continue;
    if (r.failed && !includeFailed) continue;
    const points = map[r.grade];
    if (points == null) continue; // godkänt utan numeriskt värde
    const credits = r.credits ?? 0;
    if (credits <= 0) continue;
    sumPoints += points * credits;
    sumCredits += credits;
    counted.push(r);
  }
  return {
    average: sumCredits > 0 ? sumPoints / sumCredits : null,
    totalCredits: sumCredits,
    counted,
  };
}
