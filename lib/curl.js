// Tolkar ett `curl`-kommando (t.ex. "Copy as cURL (bash)" från Chrome/Firefox
// DevTools) till { url, method, headers }. Stödjer enkel-/dubbelcitat,
// radfortsättning med \ samt vanliga flaggor (-H, -b/--cookie, -X, --data*).

function tokenize(input) {
  // Ta bort radfortsättningar (\<newline> i bash, ^<newline> i cmd) och newlines.
  const src = input
    .replace(/\\\r?\n/g, " ")
    .replace(/\^\r?\n/g, " ")
    .replace(/`\r?\n/g, " "); // PowerShell

  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      i++;
      continue;
    }
    let token = "";
    while (i < n && !/\s/.test(src[i])) {
      const ch = src[i];
      if (ch === "'") {
        // enkelcitat: allt råt fram till nästa '
        i++;
        while (i < n && src[i] !== "'") token += src[i++];
        i++; // hoppa över avslutande '
      } else if (ch === '"') {
        i++;
        while (i < n && src[i] !== '"') {
          if (src[i] === "\\" && i + 1 < n) {
            token += src[i + 1];
            i += 2;
          } else {
            token += src[i++];
          }
        }
        i++;
      } else if (ch === "\\" && i + 1 < n) {
        token += src[i + 1];
        i += 2;
      } else {
        token += ch;
        i++;
      }
    }
    tokens.push(token);
  }
  return tokens;
}

export function parseCurl(input) {
  const tokens = tokenize(input.trim());
  if (tokens[0] !== "curl") {
    // Tillåt att man klistrar in utan "curl"-prefix.
    if (!/^https?:\/\//.test(tokens[0])) {
      throw new Error('Hittade inget "curl"-kommando eller en URL i indatan.');
    }
  }

  const headers = {};
  let url = null;
  let method = null;
  let body = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = () => tokens[++i];

    if (t === "curl") continue;
    if (t === "-H" || t === "--header") {
      const h = next();
      const idx = h.indexOf(":");
      if (idx > -1) {
        const key = h.slice(0, idx).trim();
        const val = h.slice(idx + 1).trim();
        headers[key.toLowerCase()] = val;
      }
    } else if (t === "-b" || t === "--cookie") {
      headers["cookie"] = next();
    } else if (t === "-X" || t === "--request") {
      method = next();
    } else if (
      t === "--data" ||
      t === "--data-raw" ||
      t === "--data-binary" ||
      t === "-d"
    ) {
      body = next();
    } else if (t === "--compressed" || t === "--location" || t === "-L") {
      // ignorera – fetch hanterar detta
    } else if (t.startsWith("-")) {
      // okänd flagga; om den tar ett värde är detta en gissning, hoppa inte
    } else if (/^https?:\/\//.test(t)) {
      url = t;
    }
  }

  if (!url) throw new Error("Kunde inte hitta någon URL i curl-kommandot.");
  if (!method) method = body ? "POST" : "GET";

  return { url, method, headers, body };
}
