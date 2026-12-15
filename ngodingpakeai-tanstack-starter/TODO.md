# TODO.md

> Shared prioritized work queue. Agents must update checkboxes as work is
> verified. Do not mark something done merely because code exists; use the
> stated verification where relevant.

## P0 — Protect and understand the current working tree

- [ ] Before any new feature work, inspect `git status --short --branch`,
      `git diff --stat`, and relevant diffs.
- [ ] Do not discard the current uncommitted cashier/recognition/printer/pricing
      work.
- [ ] Classify all currently untracked source files vs generated/local data.
- [ ] Decide which new source/migration/test files belong in the next commit.
- [ ] Keep `.env.local` private and out of Git/shared handoff text.

## P0 — Verify database migrations 0007–0010

- [x] Confirm schema files match migrations `0007` through `0010`.
- [x] Confirm `drizzle/meta/_journal.json` and snapshots `0007`–`0010` are
      consistent.
- [x] Apply the migrations to the intended development/test database using the
      normal migration workflow.
- [x] Verify existing data migrates safely, especially quantity columns changing
      to `numeric(14,3)`.
- [x] Confirm no migration that has already been applied is edited afterward.

## P0 — Verify the active cashier/sales work end-to-end

- [ ] Verify ordinary whole-unit sale still works.
- [ ] Verify manual-price product sale.
- [ ] Verify fractional kg quantity (up to 3 decimals).
- [ ] Verify main vs retail/eceran unit lines.
- [ ] Verify stock decrement sent to the external stock app uses the correct
      quantity/unit semantics.
- [ ] Verify discount calculation, server validation, persistence, history, and
      receipt output.
- [ ] Verify cash paid/change and transfer behavior after discount.
- [ ] Verify idempotent sale request behavior remains intact.
- [ ] Verify insufficient/unlinked stock never creates a partial sale.

## P0 — Verification commands after the working tree is coherent

Run only after dependencies/services are intentionally available:

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run test:e2e` for the stock/cashier/recognition/printing flows that
      require browser/database/mock services.

Record actual results in `PROJECT_STATE.md` and `CHANGELOG_AI.md`.

## P1 — Product recognition / calibration

- [ ] Verify `product_embeddings` API authorization and store scoping.
- [ ] Verify `/kalibrasi` route is correctly protected and discoverable only for
      intended users.
- [ ] Test model/WASM loading in the actual deployment environment.
- [ ] Test recognition on representative real products under store lighting.
- [ ] Measure false positives and missed detections.
- [ ] Revisit `AUTO_ADD_MIN_SCORE`, margin, candidate threshold, stability, and
      cooldown only from measured results.
- [ ] Confirm recognition cannot accidentally add a product from another store.
- [ ] Confirm barcode detection and visual recognition do not double-add the
      same item.
- [ ] Decide how many calibration images/vectors per product are operationally
      practical.

## P1 — Thermal printer / receipt

- [ ] Test RPP02 direct print on the real cashier PC with current Chrome/Edge.
- [ ] Verify 9600 baud and ESC/POS commands match the actual printer.
- [ ] Verify Indonesian text, currency, wrapping, logo, feed/cut behavior.
- [ ] Verify reconnect after Bluetooth/serial disconnect.
- [ ] Verify fallback browser print works when Web Serial is unavailable.
- [ ] Verify receipts from both cashier and transaction history.
- [ ] Verify discount/manual-price/retail-unit lines render correctly.

## P1 — Retail/eceran stock semantics

- [ ] Confirm the business rule for converting an eceran quantity to the external
      inventory base unit.
- [ ] Check whether an explicit conversion factor is needed in Dewandra product
      data or whether the stock API already owns that mapping.
- [ ] Add/adjust tests for conversion and rounding before production use.
- [ ] Ensure fractional rounding never causes silent stock drift.

## P1 — Product/import/media cleanup

- [x] Verify 73 new Central Jaya Bangunan products and photos and skip 41 without a match in foto bangunan from BNG-495 through BNG-608 (2026-12-15).
- [ ] Reconcile the 12 mm photo and 13 mm Excel size for BNG-597 when confirmed. See the Dilewati tab in backups/bangunan-import-20261215071343298/Laporan-Barang-Bangunan.xlsx for 41 skipped SKUs.
- [x] Add and verify BNG-455 through BNG-494 and 39 photos on the Central Jaya Bangunan catalog (2026-12-15).
- [ ] Attach the Dompeng K173A photo to BNG-492 when available. User deferred this photo on 2026-12-15.
- [x] Match all 454 Central Jaya Bangunan catalog names to Daftar Barang in ../data_barang.xlsx, including 141 corrections. Verify the public catalog and list 40 Excel-only SKUs separately (2026-12-13).
- [x] Correct 35 Gemilang Elektronik SKUs using Daftar Barang, reassign the three conflicts and verify all 252 cards and affected inventory links (2026-12-13).
- [x] Verify all 252 Gemilang Elektronik catalog names against ../data_barang.xlsx and check the five reassigned SKUs against the import record (2026-12-13).
- [x] Verify all 267 Dewi Foto Copy names against Daftar Barang in ../data_barang.xlsx by SKU (2026-12-13).
- [x] Verify the requested Rezeki Tani six photos, two names, dispenser price and two deletions in the local catalog and PostgreSQL (2026-12-13).
- [x] Export Medivac al and all 231 active pupuk products to ../data_barang.xlsx. The older update_barang_toko.xlsx still contains the old name.
- [x] Verify Gambas Hanoman F1, the catalog-only removal of Kurnia and the Posat 5L replacement photo. Check ExcelJS and all product rows against the local catalog.
- [x] Rename TOKO BANGUNAN Excel products BNG-467/489/490/492 from "Dong Feng" to "Dompeng", update their Google-photo links, and align the two matching foto bangunan filenames (2026-12-15).
- [ ] Review new import/sync scripts and keep only supported operational scripts.
- [ ] Confirm generated backup/import-preview artifacts should remain local and
      are properly ignored where appropriate.
- [ ] Review modified product images before committing a large binary diff.
- [ ] Add or confirm source photos for the 68 building SKUs marked gray in update_barang_toko_bangunan.xlsx, then reconcile their catalog image links.
- [ ] Verify `UPLOAD_DIR` persistence and `/products/<file>` serving in the
      intended production setup.
- [ ] Verify the MobileNet model asset is intentionally shipped and licensed as
      needed.

## P1 — Catalog error resilience

- [x] Replace the raw `/katalog` loader error with a clear Indonesian error state and retry button.
- [x] Verify `/katalog` renders the product grid when PostgreSQL is healthy.
- [ ] Consider the same error state for `/katalog-pemilik` and `/kasir`.

## P1 — Documentation consistency

- [ ] Fix README backup text: workflow is currently manual, not daily.
- [ ] Update README database migration table to include the current migrations
      after they are finalized/committed.
- [ ] Document `/kalibrasi`, recognition APIs, direct printer workflow,
      manual-price/fractional qty, and retail/eceran behavior after verification.
- [ ] Clean mixed-language deployment notes if desired, without changing their
      technical meaning.
- [ ] Keep `PROJECT_STATE.md` current after every substantial handoff.

## P2 — Production readiness

- [ ] Choose and verify a real production database backup schedule/retention
      strategy.
- [ ] Verify restore procedure from an actual backup.
- [ ] Deploy behind HTTPS/TLS so camera features work on cashier/mobile devices.
- [ ] Confirm `BETTER_AUTH_URL`, stock-app URLs, SSO secret setup, and inventory
      API configuration for production without exposing values.
- [ ] Confirm persistent product-upload storage across deployments.
- [ ] Re-run critical E2E flows against a production-like environment.
- [ ] Verify store/user permissions with representative admin and cashier
      accounts.

## Handoff discipline

For every agent switch:

- [ ] Update `PROJECT_STATE.md` Current Handoff.
- [ ] Check off verified TODO items.
- [ ] Append `CHANGELOG_AI.md`.
- [ ] Update `DECISIONS.md` only if a real decision changed.

## 2026-12-15 | Public repository and phone preview

- [x] Verify production build, type checking, unit suite and public catalog from a phone viewport.
- [x] Separate working spreadsheets and original photo folders from publishable code and assets.
- [ ] Arrange a permanent host and persistent PostgreSQL if continuous public operation is requested.
