# DECISIONS.md

> Architectural and product decisions that future agents must preserve unless
> the user explicitly changes them or current code proves this document stale.
> This is **not** a daily changelog.

## D-001 — Keep the locked core stack

**Status:** Confirmed

Use:

- TanStack Start / TanStack Router
- React
- PostgreSQL
- Drizzle ORM
- Better Auth
- Zod
- Tailwind CSS v4 / current UI stack

Do not migrate the project to another framework, ORM, database, or auth system
as a convenience refactor.

## D-002 — The active application lives in `ngodingpakeai-tanstack-starter/`

**Status:** Confirmed

The repository root contains planning/data assets, while the application code,
package scripts, migrations, tests, and app-level `AGENTS.md` live in
`ngodingpakeai-tanstack-starter/`.

Agents working in Orca should normally use this application folder as the
working directory, while still reading `../dewandra-grup-PRD.md` when product
intent is needed.

## D-003 — Current code is newer than parts of the original PRD

**Status:** Confirmed

The PRD is valuable for business goals, but some terminology/architecture has
evolved. In particular:

- current Better Auth roles are `admin` and `user`,
- the external stock application now owns important inventory responsibilities,
- the implementation includes online orders, stock linking, SSO, manual pricing,
  retail units, and other features beyond the earliest schema text.

When PRD and implementation conflict, inspect current code and tests before
changing behavior.

## D-004 — Inventory source of truth is the external stock application

**Status:** Confirmed by current README/code/history

Dewandra Grup links stores/products to the external stock app and uses its API
for stock availability and stock-changing transactions.

Implications:

- do not silently create a second independent stock truth in Dewandra Grup,
- unlinked products must not be treated as safely sellable,
- stock-changing sale/order behavior must preserve idempotency and failure
  handling,
- purchase/adjustment responsibilities that belong to the stock app should not
  be duplicated here without an explicit product decision.

## D-005 — Enforce store access on the server

**Status:** Confirmed

Owner/admin can access all allowed stores; cashier/default users are scoped to
their assigned store. An account without a store must not automatically gain
store data.

UI hiding is not authorization. API/services/loaders must preserve server-side
session, permission, and store-scope checks.

## D-006 — Keep HTTP routes thin and domain queries in services

**Status:** Confirmed

Pattern:

`route/API -> authentication/authorization -> Zod validation -> service -> DB`

- Domain Drizzle queries belong in `src/services/`.
- Server-only modules use `.server.ts`.
- Request/response/cookie concerns stay in the route/API layer.
- Validate mutations on the server.

## D-007 — Drizzle migrations are append-only release history

**Status:** Confirmed

For schema changes:

1. edit schema,
2. generate migration,
3. inspect SQL,
4. apply migration,
5. commit SQL + `drizzle/meta` together.

Do not rewrite an already-applied migration or repair problems with destructive
database resets.

## D-008 — Product images need persistent runtime storage in production

**Status:** Current implementation direction

Uploaded product images are exposed as `/products/<file>`. Current deployment
work supports `UPLOAD_DIR/products` for persistent runtime files.

On production hosts, do not rely on a fresh application build directory to
retain user-uploaded product images.

## D-009 — Manual-priced products are first-class behavior

**Status:** In active implementation

A product may require the cashier/customer flow to provide the unit price.
Current code uses `price_is_manual`; manual price must be validated server-side
and must be at least Rp 1.

Do not "fix" zero/static prices by removing manual-price semantics.

## D-010 — Fractional quantities are supported where the product/unit allows it

**Status:** In active implementation

The current migration direction changes relevant stock/item quantity fields to
`numeric(14,3)`. Manual-priced/kg/retail flows can use fractional quantities,
while ordinary whole-unit products still require integer quantities.

All affected layers must agree: validators, cart, checkout, sales/orders,
database, stock API conversion, history, and receipts.

## D-011 — Products may have a second retail/eceran selling unit

**Status:** In active implementation

Current product fields:

- `retail_unit`
- `retail_price`
- `retail_price_is_manual`

Cashier lines distinguish main (`utama`) vs retail (`eceran`) mode. Do not merge
these two cart lines merely because they reference the same product ID.

Before production, verify how retail quantities convert to the external stock
app's base unit. Do not assume a conversion factor that is not represented by
current data/contracts.

## D-012 — Sale discount is stored explicitly

**Status:** In active implementation

Current migration adds `sales.discount_amount`. The observed E2E behavior
requires discount to be non-negative and less than the subtotal.

Preserve the relationship:

`total = subtotal - discount`

Receipt/history/API calculations must remain consistent.

## D-013 — Product camera recognition is local embedding-based matching

**Status:** Experimental / active implementation

Current direction:

- MobileNet-based image embedding in the browser,
- 1024-dimensional vectors,
- calibrated vectors stored in `product_embeddings`,
- recognition index served by authenticated API,
- candidate/auto-add thresholds evaluated client-side,
- a `/kalibrasi` workflow stores examples.

This is not yet a license to replace recognition with a remote AI API. Any major
change to model/provider/privacy behavior requires an explicit decision.

Real-store calibration and accuracy must be measured before calling this
production-ready.

## D-014 — Direct thermal printing uses ESC/POS + Web Serial, with browser print fallback

**Status:** Experimental / active implementation

Current code targets an RPP02-type printer and opens Web Serial at 9600 baud.
Receipt bytes are ESC/POS.

Do not remove browser-print fallback. Direct-print behavior must be tested on
the real cashier Windows/browser/printer setup before production.

## D-015 — Camera features require a secure browser context

**Status:** Confirmed by deployment notes/browser platform behavior in current implementation

For real devices, use HTTPS (localhost is a development exception). Production
deployment should use TLS and keep `BETTER_AUTH_URL` aligned with the browser
origin.

## D-016 — Automatic scheduled database backup is currently disabled

**Status:** Confirmed by latest commit/workflow

`.github/workflows/backup.yml` currently uses manual `workflow_dispatch`.
Do not tell operators that GitHub Actions is performing a daily backup unless a
schedule is deliberately restored and verified.

A separate production backup policy is still required.

## D-017 — Never put secrets into shared agent-memory files

**Status:** Confirmed

Shared Markdown files may mention environment-variable names but never values.
`.env.local` remains private and uncommitted.

## Decision-change template

When a real decision changes, append a new entry or mark the old entry
superseded:

```md
## D-0XX — Decision title

Status: Confirmed | Experimental | Superseded
Date:
Decided by:
Reason:
Consequences:
Supersedes:
```
