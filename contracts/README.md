# Contracts

What the screens and the server of CardCollector agree on: for each operation what goes in, what comes out and how it can refuse. They are Zod schemas in TypeScript.

- The rules are in [docs/backend/02-contract-rules.md](../docs/backend/02-contract-rules.md).
- The list of all the operations, written from these files, is in [docs/backend/03-operations.md](../docs/backend/03-operations.md).
- How the server uses them is in [docs/backend/01-architecture.md](../docs/backend/01-architecture.md).

```text
src/        the contracts, one file for each domain
examples/   a real call for each operation, and in things.ts the cards that they share
test/       the rules that every contract follows
scripts/    writes the list of the operations
```

`pnpm install`, then `pnpm check`. It needs Node.js 22.18 or newer, and no database.

The first step of WU-40 moves this folder inside the app.
