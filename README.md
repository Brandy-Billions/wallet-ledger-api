# Wallet Ledger API

[![CI](https://github.com/Brandy-Billions/wallet-ledger-api/actions/workflows/ci.yml/badge.svg)](https://github.com/Brandy-Billions/wallet-ledger-api/actions/workflows/ci.yml)

A backend for holding and moving money. People open wallets, receive deposits and pay each other. The focus is correctness: a retry never pays twice, and simultaneous transfers never overspend.

**Built with:** Nest.js, TypeScript, PostgreSQL, Prisma, Jest, GitHub Actions

## How it keeps money safe

| Problem | What this API does |
| --- | --- |
| The app times out and sends the transfer again | Each transfer needs an `Idempotency-Key`. The key is saved in the same database transaction as the transfer, so a retry returns the original result. |
| Two transfers spend the same balance at once | Both wallet rows are locked with `SELECT ... FOR UPDATE` before the balance is checked. |
| A pays B while B pays A, and each waits for the other | Wallets are always locked in id order, so a deadlock cannot form. |
| A bank sends the same deposit webhook twice | The bank's reference is unique, so only the first one is credited. |
| Someone fakes a deposit webhook | The request must carry an HMAC-SHA256 signature of its exact bytes. |
| Decimal rounding loses kobo | Amounts are whole minor units (`"250000"` is NGN 2,500.00), sent as strings and stored as `BIGINT`. |
| A bug tries to make a balance negative or edit history | PostgreSQL refuses: a check constraint covers balances, and a trigger makes ledger entries append-only. |

Every movement writes two entries that add up to zero (double-entry bookkeeping). `npm run ledger:check` recalculates every balance from the entries, and the tests do the same after every test.

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Get an access token |
| POST, GET | `/wallets` | Open a wallet (NGN or USD), list your wallets |
| GET | `/wallets/:id` | Balance |
| GET | `/wallets/:id/entries` | Statement, newest first, with cursor paging |
| POST | `/transfers` | Send money (needs `Idempotency-Key`) |
| POST | `/webhooks/deposits` | Signed deposit notice from a payment provider |
| GET | `/health` | Checks the database |

Interactive docs are at `/docs`.

## Run it

You need Node.js 22 and a PostgreSQL database: Docker, or a free [Neon](https://neon.com) one.

```bash
npm install
cp .env.example .env      # then fill in the values
docker compose up -d      # skip this if you use Neon
npm run db:migrate
npm run start:dev         # http://localhost:3000/docs
```

Register at `/docs`, open a wallet, then pretend to be the bank and add NGN 10,000:

```bash
npm run demo:deposit -- <walletId> 1000000
```

## Tests

```bash
npm test
```

These run against a real PostgreSQL database, because locks and constraints cannot be tested with mocks. They write test data, so use a local database rather than your live one. They include 10 identical requests at once, 20 transfers racing for one balance, and two wallets paying each other at the same time.

## Limits

This is a portfolio project, not a licensed payment system. Deposits are simulated, and it has no KYC, currency exchange, refunds or token refresh. Rate limits are kept in memory, so running several copies would need a shared store such as Redis.
