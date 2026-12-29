# Legeaftale

En app, der gør det let for forældre at aftale legeaftaler mellem deres børn og vennerne. Forældrene melder, hvornår barnet er ledigt, og kan se, hvilke venner i vennekredsen der er ledige på samme tid.

Rigtige familier kan oprette en konto, blive venner via et link og aftale lege. Appen åbnes i browseren på telefonen og kan lægges på hjemmeskærmen.

**Demo med opdigtede data:** https://johandeplace-cmd.github.io/legeaftale/

<p>
  <img src="assets/ledige.png" alt="Ledige venner" width="260">
  <img src="assets/aftaler.png" alt="Aftaler" width="260">
  <img src="assets/venner.png" alt="Venner" width="260">
</p>

## Hvad kan appen?

- **Ledige:** se hvilke venner der er ledige samtidig med dit barn, filtreret efter kreds og alder
- **Min tid:** meld ledig dag for dag, og træk optaget tid fra Google, Apple eller Outlook fra (iCal-link)
- **Aftaler:** invitationer, faste lege, åben leg med pladser og "Er I frie i dag?", hvor første ja vinder
- **Venner:** invitationslink til en familie eller en hel klasse. Begge familier skal godkende, før noget deles
- **Familie:** flere børn, begge forældre, barnekort, kontaktkort, påmindelser og kalenderabonnement
- **Privatliv:** hent alle data, eller slet kontoen, direkte i appen

## Kør lokalt

Kræver Node 22 eller nyere.

```bash
npm ci
npm run dev    # http://localhost:8787 med en lokal database
npm test
```

## Læg den online

Appen ligger på https://legeaftale.vorestavle.workers.dev som én Cloudflare Worker med en D1-database i EU. Udgiv ændringer sådan:

```bash
npx wrangler login
npm run deploy
```

På en anden Cloudflare-konto skal databasen først oprettes med `npx wrangler d1 create legeaftale --jurisdiction eu`, og `database_id` rettes i `wrangler.jsonc`. EU-jurisdiktionen kan kun vælges ved oprettelsen.

Sæt `CONTACT` i `wrangler.jsonc` til en e-mail, som forældre kan skrive til. Den vises på privatlivssiden.

## Mappestruktur

```
.
├── public/        # selve appen: HTML, CSS, JS, service worker (intet byggetrin)
├── src/           # serveren: login, handlinger, push, kalender og påmindelser
│   └── state.js   # afgør, hvad en familie må se om andre
├── migrations/    # databasens tabeller
├── test/          # test af server og kalender
└── demo/          # den oprindelige prototype, udgives på GitHub Pages
```

## Sikkerhed kort

- Adgangskoden strækkes på telefonen (PBKDF2, 600.000 runder), og serveren gemmer kun en saltet hash af resultatet.
- Der sendes ingen e-mails. En glemt adgangskode nulstilles med den gendannelseskode, man får ved oprettelsen.
- Push-beskeder sendes uden indhold. Telefonen henter selv teksten.

## Design

Udseendet følger temaet **Hum** fra [Hallmark](https://github.com/Nutlope/hallmark): kornet cremefarvet papir, iturevne kanter, knapper som karton. Appen bruger skrifttypen Fredoka, som ligger lokalt, så besøg ikke deles med skrifttjenester. Demoen bruger Chillax. Pæregul er handlinger og "ledig", koral markerer fælles tid, blå er links, og mint betyder ja. De tegnede børneavatarer er bevaret. Mørk tilstand følger telefonens indstilling.

Designvalgene står i de første CSS-kommentarer i `public/style.css`. Tjek med:

```bash
node <hallmark-mappe>/scripts/sloplint.mjs demo/index.html --scope app --genre playful
```

## Licens

Ikke valgt endnu.

`public/vendor/ical.min.js` er [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0). Fredoka er under SIL Open Font License.
