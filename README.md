# Ladok betygssnitt

Hämtar dina kursresultat från Ladok och räknar ut ditt **betygssnitt**
(A–F, poängviktat). Ladok har ingen publik student-API, så verktyget använder
en riktig webbläsare där du loggar in som vanligt, sparar din session och
återanvänder den för att läsa dina egna betyg. Inget lösenord lagras.

## Så funkar det (reverse-engineerat)

Studentwebben pratar med ett internt REST-API på
`https://student.ladok.se/student/proxy/29/…`. Verktyget anropar tre endpoints:

1. `studiedeltagande/.../student/inloggad/som` – vem du är (ditt student-UID).
2. `studiedeltagande/.../kurstillfallesdeltagande/student/<uid>` – alla dina kurser.
3. `resultat/.../studentenskurser/egenkursinformation/student/<uid>/kursUID/<kurs>`
   – slutbetyg per kurs.

Snittet räknas poängviktat på sjugradiga skalan (**A=5, B=4, C=3, D=2, E=1**),
viktat med varje kurs högskolepoäng. P/G-kurser och underkända räknas inte in.

```
snitt = Σ(betygspoäng × hp) / Σ(hp)
```

## Användning

```sh
npm install
npx playwright install chromium   # första gången

npm run betyg     # gör allt
```

`npm run betyg` är allt du behöver:

- **Giltig session sparad?** → hämtar betygen direkt, ingen webbläsare.
- **Ingen/utgången session?** → öppnar automatiskt ett inloggningsfönster mot
  Ladok. Logga in med ditt KTH-konto (MFA funkar). När du är inne sparas
  sessionen och fönstret **stängs av sig självt**, varpå betygen hämtas.

Inget lösenord matas in i verktyget – du loggar in i den riktiga Ladok-sidan.

## Filer

| Fil | Roll |
|-----|------|
| `bin/betyg.js`   | Huvudkommandot: loggar in vid behov, hämtar betyg, räknar snittet. |
| `lib/login.js`   | Interaktiv inloggning + sparar/återanvänder sessionen. |
| `lib/ladok.js`   | Uttolkning av Ladoks JSON + snittberäkning. |
| `bin/capture.js` | (Valfritt) Spelar in alla API-svar – för felsökning om Ladok ändrar sitt API. |
| `bin/inspect.js` | (Valfritt) Visar fältnamn i ett sparat JSON-svar. |

## Sekretess

`data/` (din session, ditt UID, dina betyg) är `.gitignore`:ad. Session-cookien
är din inloggning – dela den inte. Den slutar gälla efter en stund.
