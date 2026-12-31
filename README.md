# CardCollector

A register of your own Yu-Gi-Oh!, Pokémon and Magic cards, for a server at home. Every card you own, in which language and condition, where it is, what you paid and what it is worth today. Each person of the house has an account, in English or Italian.

It keeps its own copy of the catalogues of the three games and saves the prices of Cardmarket every day, so the value over time is yours too.

- **Run it on a server**: [ops/README.md](ops/README.md), from the first start to the backups. It needs only Docker, on a computer with an Intel or AMD processor (amd64).
- **Work on it**: [app/README.md](app/README.md). It is Next.js with PostgreSQL. The migrations are in `db/migrations`.

The catalogues come from YGOPRODeck, YGOJSON, TCGdex, Scryfall and MTGJSON, and the rates of exchange from the European Central Bank through Frankfurter. This project is not connected with them, nor with the publishers of the games. The licences of what is inside the image are in `app/public/licences`.
