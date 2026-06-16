#!/usr/bin/env node
// Läser ett curl-kommando från request.txt (eller stdin), spelar upp anropet
// och sparar svaret till data/resultat.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseCurl } from "../lib/curl.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const configPath = join(root, "config.json");
const reqPath = process.argv[2] || join(root, "request.txt");

// Bygger anropet från config.json (token/cookie + url) ELLER request.txt (curl).
function buildRequest() {
  if (existsSync(configPath)) {
    const cfg = JSON.parse(readFileSync(configPath, "utf8"));
    if (!cfg.url) throw new Error("config.json saknar fältet 'url'.");
    const headers = {
      accept: "application/json",
      ...(cfg.headers || {}),
    };
    if (cfg.token) headers["authorization"] = `Bearer ${cfg.token}`;
    if (cfg.cookie) headers["cookie"] = cfg.cookie;
    if (!headers["authorization"] && !headers["cookie"]) {
      throw new Error("config.json behöver antingen 'token' eller 'cookie'.");
    }
    return { url: cfg.url, method: cfg.method || "GET", headers, body: cfg.body };
  }
  if (existsSync(reqPath)) {
    return parseCurl(readFileSync(reqPath, "utf8"));
  }
  throw new Error(
    `Hittar varken config.json eller ${reqPath}.\n` +
      'Antingen: klistra in "Copy as cURL" i request.txt,\n' +
      "eller: skapa config.json med { \"url\": \"…\", \"token\": \"…\" } (se config.example.json)."
  );
}

async function main() {
  const { url, method, headers, body } = buildRequest();
  console.error(`→ ${method} ${url}`);

  const res = await fetch(url, {
    method,
    headers,
    body: body ?? undefined,
  });

  console.error(`← ${res.status} ${res.statusText}`);
  const text = await res.text();

  if (!res.ok) {
    console.error("Anropet misslyckades. Första 500 tecknen av svaret:");
    console.error(text.slice(0, 500));
    if (res.status === 401 || res.status === 403) {
      console.error(
        "\nTrolig orsak: din session/cookie har gått ut. Gör om Copy-as-cURL i webbläsaren."
      );
    }
    process.exit(1);
  }

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    console.error("Svaret var inte JSON. Första 500 tecknen:");
    console.error(text.slice(0, 500));
    process.exit(1);
  }

  mkdirSync(join(root, "data"), { recursive: true });
  const out = join(root, "data", "resultat.json");
  writeFileSync(out, JSON.stringify(json, null, 2));
  console.error(`✓ Sparade svaret till ${out}`);
}

main().catch((e) => {
  console.error("Fel:", e.message);
  process.exit(1);
});
