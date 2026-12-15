# Legeaftale

En app, der gør det let for forældre at aftale legeaftaler mellem deres børn og vennerne. Forældrene melder, hvornår barnet er ledigt, og kan se, hvilke venner i vennekredsen der er ledige på samme tid.

> **Status:** klikbar prototype. Alt kører i browseren med opdigtede data, der er ingen server, og intet bliver delt med andre.

**Prøv den:** `https://<github-bruger>.github.io/legeaftale/` (virker, når GitHub Pages er slået til)

<p>
  <img src="assets/ledige.png" alt="Ledige venner" width="260">
  <img src="assets/aftaler.png" alt="Aftaler" width="260">
  <img src="assets/venner.png" alt="Venner" width="260">
</p>

## Hvad kan prototypen?

- **Ledige:** se hvilke venner der er ledige samtidig med dit barn, filtreret efter kreds (skole, fritid, familie, lokalområdet) og alder
- **Min tid:** meld barnets ledige tider dag for dag, eller hent dem fra kalenderen
- **Aftaler:** invitationer, faste lege, åben leg med pladser og "Er I frie i dag?", hvor første ja vinder
- **Venner:** vennekredse, venneanmodninger, som begge familier skal godkende, og mulighed for at skjule ledighed for bestemte venner
- **Familie:** barnekort (allergier, kæledyr, hvem må hente), kontaktkort og påmindelser

Alderen styrer blandt andet filtre, forslag, anbefalet længde på legen, og om barnet må gå selv.

## Kør lokalt

Det er én HTML-fil uden byggetrin:

```bash
# Åbn direkte
open index.html

# eller med en lille webserver
python3 -m http.server 8000
# gå til http://localhost:8000
```

Prototypen gemmer sin tilstand i browserens `localStorage` under nøglen `legeaftale-proto`. Ryd den for at starte forfra.

## Mappestruktur

```
.
├── index.html               # hele prototypen (HTML, CSS og JS i én fil)
├── assets/                  # screenshots til README
├── docs/
│   └── ROADMAP.md           # køreplan
├── .github/workflows/
│   └── pages.yml            # udgiver på GitHub Pages ved push til main
├── .editorconfig
└── .gitignore
```

## Design

Udseendet følger temaet **Hum** fra [Hallmark](https://github.com/Nutlope/hallmark): kornet cremefarvet papir, iturevne kanter, knapper som karton og skrifttypen Chillax. Pæregul er handlinger og "ledig", koral markerer fælles tid, blå er links, og mint betyder ja. De tegnede børneavatarer er bevaret. Mørk tilstand følger telefonens indstilling.

Designvalgene står i den første CSS-kommentar i `index.html`. Tjek med:

```bash
node <hallmark-mappe>/scripts/sloplint.mjs index.html --scope app --genre playful
```

## Licens

Ikke valgt endnu.
