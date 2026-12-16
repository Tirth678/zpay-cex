# ZPay Centralised Exchange

ZPay Centralised Exchange is a TypeScript and Bun project built with Elysia and
Prisma ORM 8. This repository contains the exchange project's first version,
including its authentication and trading functionality. The routes documented
below describe the **v1 part of the project**, not a separate or complete API
product.

## V1 scope

V1 currently provides user signup and signin, authenticated limit and market
orders, matching, balances, order cancellation, and aggregated market depth.
Orders, fills, and balances are stored in PostgreSQL through Prisma. The
Postman walkthrough below demonstrates two matched trades across all four
combinations of limit and market buy and sell orders.

The current matching implementation has two main limitations: order placement
is serialized per market, which limits throughput for a single symbol, and
funding/market setup is not exposed through public endpoints. See
[Current limitations](#current-limitations) for the details.

## Stack

- TypeScript and Bun
- Elysia for the HTTP server and routes
- Prisma ORM 8 and PostgreSQL for persistence
- Prisma Composer for local development and deployment

## Repository layout

- `src/index.ts` — application entry point
- `src/v1/` — version 1 authentication and exchange implementation
- `src/prisma/` — Prisma schema, migrations, and database setup
- `module.ts`, `service.ts` — Composer module and service configuration
- `prisma.config.ts` — Prisma configuration

The remainder of this README explains how to run the project and use the v1
trading functionality.

## Run locally

Set `DATABASE_URL` and `JWT_SECRET` in `server/.env`, then run:

```bash
bun run dev:composer
```

Composer starts the API and a local Prisma Postgres database, then applies the
committed migrations. The API URL may use a port other than 3000 if that port is
busy. Get the actual URL with:

```bash
bun prisma dev url server.app
```

Use the printed URL as Postman's `baseUrl`. Stop the local services with
`bun prisma dev stop`.

The API reads its JWT secret through the Composer service input. Do not commit
`server/.env`. Production must provide the `JWT_SECRET` platform secret.

## Deploy

```bash
bun run deploy
```

This builds the app and deploys it through Prisma Composer. The production
database migration target is the `production` ref at
`migrations/app/refs/production.json`. Preview and local Composer environments
use the latest emitted contract. See [Prisma Composer deployment
documentation](https://docs.prisma.io/docs/composer/deploying) for environment
setup details.

## Prisma schema and migrations

- Contract: `src/prisma/contract.prisma`
- Prisma and Composer configuration: `prisma.config.ts`
- Composer app and service: `module.ts` and `service.ts`
- Seeded development users: `src/prisma/seed.ts`

After changing the contract, emit it and plan a migration:

```bash
bun run contract:emit
bun prisma migration plan --name <change-name>
```

Point the production ref at the planned migration so deployment applies it:

```bash
bun prisma migration ref set production <migration-directory>
```

Commit the contract, migration, and ref together.

## Authentication

All exchange endpoints require a bearer token. Tokens are issued by the auth
routes and expire after 24 hours.

### Sign up

`POST {{baseUrl}}/auth/v1/signup`

```json
{
  "username": "buyer-one",
  "password": "change-this-password"
}
```

Passwords must be at least 8 characters. A successful response contains a
token and the public user fields:

```json
{
  "token": "<jwt>",
  "user": {
    "id": 1,
    "username": "buyer-one"
  }
}
```

### Sign in

`POST {{baseUrl}}/auth/v1/signin`

```json
{
  "username": "buyer-one",
  "password": "change-this-password"
}
```

An invalid username or password returns `401`.

## Exchange endpoints

Set the `Authorization` header on each request to `Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/exchange/v1/orders` | Place a limit or market order |
| `GET` | `/exchange/v1/orders` | List the authenticated user's orders |
| `DELETE` | `/exchange/v1/orders/:id` | Cancel an open or partially filled limit order |
| `GET` | `/exchange/v1/depth/:symbol` | Read aggregated bids and asks |
| `GET` | `/exchange/v1/balances` | Read the authenticated user's balances |

Order requests identify the user from the JWT. Do not send a `userId` in the
body.

### Limit order

```json
{
  "symbol": "XYZ",
  "side": "BUY",
  "type": "LIMIT",
  "price": 100,
  "qty": 2
}
```

`side` is `BUY` or `SELL`. A limit order can rest on the book if it does not
cross an opposing order. When it crosses, trades execute at the resting order's
price. Matching follows price-time priority (earlier order first).

### Market order

```json
{
  "symbol": "XYZ",
  "side": "BUY",
  "type": "MARKET",
  "qty": 2
}
```

Market orders execute immediately against available limit orders. They do not
rest on the book. Any unfilled remainder is cancelled; a partially filled
market order therefore returns `status: "CANCELLED"` with its `filledQty`.
Market buys reserve the quote amount implied by the currently available asks.
The quote asset is currently `USD`. If no opposing limit orders are available,
the market order is recorded as cancelled with `filledQty: 0`.

Prices and quantities must be positive integers. The service treats these as
raw integer units and does not convert decimals to cents or another scale. Keep
the price, quantity, and balance units consistent. Limit notional
(`price * qty`) must fit a signed 32-bit integer.

## Matching and balance behavior

- A buy reserves `USD` (limit: `price * qty`; market: the currently matchable
  ask notional). A sell reserves the base asset named by the market symbol.
- Settlement, order updates, balance updates, and fill creation happen in one
  Prisma transaction. If a step fails, the transaction rolls back.
- Limit orders may remain `OPEN` or `PARTIALLY_FILLED`; completed orders become
  `FILLED`.
- Market orders are immediate-or-cancel. Unfilled quantity is not left on the
  book.
- Self-trades are rejected with `409`.
- The order book contains remaining quantity for open and partially filled
  limit orders, grouped by side and price.

An order response includes `id`, `userId`, `stockId`, `side`, `type`, `price`,
`qty`, `filledQty`, `status`, and `createdAt`. `price` is `null` for a market
order. Fills are recorded separately; the order response does not include its
fill list.

### Cancel an order

`DELETE {{baseUrl}}/exchange/v1/orders/{{orderId}}`

Headers:

```text
Authorization: Bearer {{limitBuyerToken}}
```

The authenticated owner can cancel an `OPEN` or `PARTIALLY_FILLED` limit order.
The remaining reserved amount is returned to `available`, and the order status
becomes `CANCELLED`. Market orders are immediate-or-cancel and cannot be
cancelled after placement.

### Errors

- `401`: missing or invalid bearer token.
- `400`: invalid order ID or unsupported integer/notional range.
- `404`: unknown market symbol or an order not owned by the caller.
- `409`: insufficient available balance, self-trade, or inconsistent balance
  reservation.
- Invalid request shapes are rejected by Elysia's request validation.

Balances and market symbols must already exist in the database. There is no
public deposit, withdrawal, market-creation, or balance-funding endpoint in v1.
New users cannot trade until an operator or trusted setup process creates their
`Balance` rows and funds them. The `Stock` row for the requested symbol must
also exist.

## Postman: two matched trades

This sequence covers `LIMIT BUY`, `LIMIT SELL`, `MARKET BUY`, and `MARKET SELL`
in two matched trades. Run it against a local Composer environment and a test
market with no unrelated open orders.

A Postman collection and environment for this walkthrough can be found in
`postman/zpay-exchange-collection.json` and `postman/zpay-exchange-env.json`.
Import these files into Postman to get started quickly.

### Environment variables

Create a Postman environment with:

| Variable | Value |
|---|---|
| `baseUrl` | URL printed by `bun prisma dev url server.app` |
| `symbol` | An existing test market symbol |
| `limitBuyerToken` | Token for the limit buyer |
| `marketSellerToken` | Token for the market seller |
| `limitSellerToken` | Token for the limit seller |
| `marketBuyerToken` | Token for the market buyer |

Create each user with the signup request above and save the response token to
the matching variable. For example, a Postman Tests script can use:

```javascript
pm.environment.set("limitBuyerToken", pm.response.json().token);
```

### Setup: create market and balances

Before the trades, create the market and test balances. A ready-to-use SQL script
is provided in `postman/setup-market-balances.sql`. Apply it to your local
database after Composer starts:

```bash
# Get the local DATABASE_URL from Composer
bun prisma dev url server.app --database

# Apply the setup script
psql "$DATABASE_URL" -f postman/setup-market-balances.sql
```

**Important**: After signing up users, check the returned user IDs and update the
`userId` values in the SQL script to match your actual signup responses.

The script creates:

- A test market with symbol `XYZ`
- Balances for four test users matching the walkthrough requirements

Starting balances after setup:

| Account | `USD` available | Base asset available |
|---|---:|---:|
| Limit buyer | 1,000 | 0 |
| Market seller | 0 | 5 |
| Limit seller | 0 | 3 |
| Market buyer | 1,000 | 0 |

### Trade 1: market sell matches a limit buy

First, place a resting limit bid.

`POST {{baseUrl}}/exchange/v1/orders`

Headers:

```text
Authorization: Bearer {{limitBuyerToken}}
Content-Type: application/json
```

Body:

```json
{
  "symbol": "{{symbol}}",
  "side": "BUY",
  "type": "LIMIT",
  "price": 100,
  "qty": 2
}
```

It should return an `OPEN` order with `filledQty: 0`.

Then send a market sell for 3 units.

`POST {{baseUrl}}/exchange/v1/orders`

Headers:

```text
Authorization: Bearer {{marketSellerToken}}
Content-Type: application/json
```

Body:

```json
{
  "symbol": "{{symbol}}",
  "side": "SELL",
  "type": "MARKET",
  "qty": 3
}
```

Expected: the market sell fills 2 at 100 and returns `CANCELLED` with
`filledQty: 2`; its remaining unit is released back to the seller. The resting
limit buy becomes `FILLED`.

### Trade 2: market buy matches a limit sell

Place a resting limit ask.

`POST {{baseUrl}}/exchange/v1/orders`

Headers:

```text
Authorization: Bearer {{limitSellerToken}}
Content-Type: application/json
```

Body:

```json
{
  "symbol": "{{symbol}}",
  "side": "SELL",
  "type": "LIMIT",
  "price": 120,
  "qty": 3
}
```

It should return an `OPEN` order with `filledQty: 0`.

Send a market buy for 5 units.

`POST {{baseUrl}}/exchange/v1/orders`

Headers:

```text
Authorization: Bearer {{marketBuyerToken}}
Content-Type: application/json
```

Body:

```json
{
  "symbol": "{{symbol}}",
  "side": "BUY",
  "type": "MARKET",
  "qty": 5
}
```

Expected: the market buy fills 3 at 120 and returns `CANCELLED` with
`filledQty: 3`; the remaining 2 are cancelled. The resting limit sell becomes
`FILLED`.

### Verify results

Use each account's token for these requests:

- `GET {{baseUrl}}/exchange/v1/orders` — inspect order statuses and filled
  quantities.
- `GET {{baseUrl}}/exchange/v1/balances` — expected final available balances:
  limit buyer: `USD 800`, base `2`; market seller: `USD 200`, base `3`; limit
  seller: `USD 360`, base `0`; market buyer: `USD 640`, base `3`. Reserved
  amounts should be zero.
- `GET {{baseUrl}}/exchange/v1/depth/{{symbol}}` — the test market should have
  no bids or asks if it had no unrelated orders before the sequence.

Each fill is persisted in the `Fill` table. The first fill should be quantity 2
at price 100; the second should be quantity 3 at price 120.

## Design notes

**Database-backed order book.** Orders, fills, and balances are persisted in
PostgreSQL. The `Map` used by the depth endpoint is a temporary per-request
aggregation rebuilt from database rows; losing process memory does not lose the
order book. This provides durability and simplicity at the cost of performance.

## Current limitations

1. **Matching throughput is serialized per market.** Order placement locks the
   market's `Stock` row inside a transaction. This lets instances sharing the
   same PostgreSQL database coordinate matching, but orders for one symbol are
   processed one at a time. More API replicas do not remove that matching
   bottleneck. This is a prototype matching engine, not a high-throughput
   exchange engine.

V1 does not include fees, market-order price protection, deposits/withdrawals,
idempotency keys, trade history endpoints, or a dedicated matching queue.

## V2 plan

Future iterations aim to address the current limitations:

- **Decoupled matching engine**: Move matching logic to a dedicated service with
  an in-memory order book, using an event log for persistence and replay.
- **Concurrent matching**: Remove the per-market serialization bottleneck with
  lock-free data structures or finer-grained locking.
- **Event sourcing**: Build a durable event log for orders, fills, and balance
  changes to enable audit trails and state reconstruction.

## Testing

### Postman tests

In Postman, use `pm.test` assertions to validate responses. Example scenarios:

- **Partial fill**: Place a limit order, then a smaller market order. Assert the
  limit order status is `PARTIALLY_FILLED` and `filledQty` matches the market
  order quantity.
- **Price-time priority**: Place two limit orders at the same price with
  different users. Assert that when a market order crosses, the earlier order
  fills first (compare `createdAt` timestamps).
- **Cancel releases balance**: Place a limit order, cancel it, then check
  balances. Assert `reserved` returns to zero and `available` increases.
- **Self-trade rejection**: Place a bid, then try to sell from the same account.
  Assert response status is `409`.
- **Insufficient balance**: Try to place an order with insufficient funds.
  Assert response status is `409`.
- **Empty book market order**: Send a market order when no opposing orders
  exist. Assert response status is `CANCELLED` with `filledQty: 0`.
- **Auth errors**: Send requests without a token or with an invalid token.
  Assert response status is `401`. Use an unknown symbol and assert `404`.
- **Notional overflow**: Place an order where `price * qty` exceeds the 32-bit
  integer limit. Assert response status is `400`.

### Automated tests

For automated testing with Bun, add test files in a `tests/` directory:

```bash
bun test tests/
```

Key test scenarios:

- **Concurrency**: Fire many parallel orders at one symbol and assert that total
  balances are conserved and no balance goes negative.
- **Balance invariants**: After each operation, verify that
  `available + reserved` equals the total balance for each user/asset pair.
- **Fill correctness**: Verify that each fill corresponds to exactly one buyer
  and one seller, and that quantities match exactly.
