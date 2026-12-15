# CHANGELOG_AI.md

> Short append-only handoff log for AI coding sessions. This is not a replacement
> for Git history. Keep entries concise and factual. Do not include secrets.

## 2026-12-11 — Shared-memory bootstrap

**Agent:** ChatGPT repository review  
**Task:** prepare Codex ↔ OpenRouter continuity files

### Observed

- Active branch: `feature/integrasi-stok`
- HEAD: `045c32b` (`chore: nonaktifkan jadwal backup otomatis`)
- Working tree contains a large uncommitted implementation set.
- Existing `AGENTS.md` was a generic starter instruction file; it is preserved
  and extended with multi-agent continuity rules.
- Major in-progress areas identified:
  - sale discount,
  - manual pricing,
  - fractional quantities,
  - retail/eceran units,
  - camera product recognition/calibration,
  - ESC/POS/Web Serial RPP02 printing,
  - product/import/media operational work,
  - deployment persistence/HTTPS notes.
- New migrations `0007`–`0010` and their meta snapshots are present but untracked
  in the uploaded snapshot.
- README backup wording is stale relative to the latest manual-only backup
  workflow.
- A local `.env.local` exists in the uploaded archive; no secret values were
  copied into these files.

### Verification

- Static repository/Git inspection only.
- No application code was executed.
- No database migration was applied.
- No tests/build/E2E were run.

### Next

Copy these five files into `ngodingpakeai-tanstack-starter/`. The next coding
agent should read them, inspect current Git diffs, then verify/continue the
existing work rather than starting over.

---

## Git context before this handoff

Recent commits already in Git:

- `045c32b` — `chore: nonaktifkan jadwal backup otomatis`
- `5900aea` — `feat: lengkapi produk nyata dan fitur operasional Dewandra`
- `58491b2` — `test: cakup integrasi stok pesanan dan kasir di e2e`
- `2569553` — `feat: integrasikan transaksi stok online dan kasir`
- `e5f6a38` — `feat: integrasikan stok read-only ke Dewandra`
- `fb4d9b3` — `feat: tambah domain lokal dan handoff SSO ke aplikasi stok`

---

## Template for future entries

```md
## YYYY-MM-DD HH:MM — <agent/model>

**Task:** ...

### Changed
- ...

### Files
- `path`
- `path`

### Database/schema
- None | ...

### Verification
- `command` — PASS/FAIL
- Not run: ...

### Known issues
- ...

### Next
1. ...
2. ...
```

## 2026-12-11 — Codex continuity review

**Task:** resume the shared in-progress work and statically audit migration metadata.

### Changed
- Updated the current handoff and checked off the two migration consistency items verified by static inspection.

### Files
- PROJECT_STATE.md
- TODO.md
- CHANGELOG_AI.md

### Database/schema
- No schema or database changes. Migrations 0007–0010 and affected schema fields align statically; snapshot IDs form a continuous chain.

### Verification
- git status --short --branch, git diff --stat, targeted git diff, and git log --oneline --decorate -10 inspected.
- Application, database, migration execution, tests, and build were not run.

### Known issues
- The working tree remains extensively dirty; prior source, assets, product photos, and imports were preserved.
- Live database migration state remains unknown.

### Next
1. Inspect the intended development database migration history and apply migrations through the normal workflow.
2. Verify cashier/stock flows, including external stock quantity semantics, when the intended environment is available.

## 2026-12-11 — Codex local database migration check

**Task:** confirm whether migrations 0007–0010 are applied before continuing the active feature work.

### Findings
- The local PostgreSQL container is healthy and the project doctor passes.
- The database records all 11 migrations. SHA-256 checksums for migrations 0007–0010 match the current SQL files.
- Live PostgreSQL metadata confirms the expected discount, manual/retail pricing, embedding table, and `numeric(14,3)` quantity/stock columns.

### Verification
- Read-only database status, doctor, migration-history/checksum query, and information-schema query.
- No migration was reapplied; application tests, E2E, and build were not run.

### Next
1. Continue P0 cashier/sales and stock integration review.
2. Resolve external stock conversion semantics for retail quantities.

## 2026-12-11 — Codex cashier stock-flow review

**Task:** inspect current tests and the quantity bridge between cashier sales and the external stock app.

### Findings
- Existing E2E coverage includes whole-unit cashier sales and discounts; unit tests cover only the shared quantity/manual-price helpers.
- No current test coverage was found for manual-price sale requests, fractional sales, or retail-unit sales.
- Stock conversion uses the inventory link conversionFactor associated with the product. There is no separate retail-to-main conversion factor in the current request/service mapping.

### Verification
- Read-only inspection of the cashier/sales services, stock conversion service, pricing tests, and stock integration E2E file.
- No tests were run and no application files were changed.

### Next
1. Decide how eceran quantities convert to the product's main/base stock unit and where that factor belongs.
2. Verify manual-price, fractional-quantity, retail-unit, discount, and external stock deduction flows.

## 2026-12-12 — Sync Central Jaya Bangunan catalog and photos

**Task:** update the building catalog from update_barang_toko_bangunan.xlsx and reconcile its photo status against foto bangunan.

### Results
- Synced all 454 BNG products: 282 inserted and 172 reconciled in the bangunan store.
- Imported 386 matched product photos as BNG WebP assets; 68 products remain without a matching source photo.
- Marked those 68 products gray and refreshed the building list in the workbook's Tanpa Foto sheet.
- Kept the 3 blank main prices manual; synced 64 retail units, including 42 set retail prices and 22 manual retail prices.
- Saved the original workbook as ../update_barang_toko_bangunan.backup-20261212-143855.xlsx.

### Verification
- ExcelJS and PostgreSQL readback matched all 454 products with zero name, price, unit, category, retail-field, or mapped image URL mismatches.
- Workbook ZIP/openpyxl checks confirmed the 386 photo references, 68 gray marks, and 68 building entries in Tanpa Foto.
- No application test suite or build was run for this data-only update.

### Remaining
- Add or confirm the 68 missing photos; two unassigned files do not clearly match a catalog item.

## 2026-12-13 - OpenRouter - katalog load error

**Task:** diagnose the user report that the catalog could not be loaded.

### Findings
- `/katalog` returned HTTP 500. The streamed error showed a Drizzle `Failed query` on `stores`, meaning PostgreSQL was unreachable rather than a catalog data bug.
- Docker Desktop repeatedly lost its engine in this environment, so `npm run db:up` could not keep the database healthy long enough to verify a successful render.

### Changes
- Added a route-level `errorComponent` to `src/routes/_public/katalog.tsx` with the message "Katalog belum dapat dimuat" and a "Coba lagi" button that invalidates the router. No service/data behavior changed.

### Verification
- `npm run lint` -> PASS
- `npm run typecheck` -> PASS
- `npm run build` -> PASS
- `curl http://localhost:3000/katalog` with DB down -> new error state rendered with the expected text and retry button.

### Remaining
- Verify the product-grid render on a stable Docker/PostgreSQL host.
- Optionally mirror the error state on `/katalog-pemilik` and `/kasir`.
- Follow-up: after a clean single Docker Desktop start, `npm run db:up` reported Healthy and `curl /katalog` returned HTTP 200 with the product grid. The friendly error state was therefore verified in both DB-down and DB-healthy conditions.

## 2026-12-13 — Rezeki Tani catalog

- Codex updated the local dispenser price (PUP-041), Medivac al and Grow Chicks names (PUP-068/069), and six photos (068, 069, 196, 245, 253, 254).
- Backed up the affected records, links and photos locally. Deleted only PUP-070 and PUP-080 from local PostgreSQL. Verified 232 remaining pupuk products and no changes to other product records.
- Checked /katalog over HTTP, including the displayed price, both name changes, both removals and all six image responses. Excel, source photos and external inventory were untouched.

## 2026-12-13 — Rezeki Tani follow-up and Excel export

- Renamed PUP-140, deactivated only PUP-217 and refreshed the PUP-250 image. Backed up the previous records and photo locally.
- Exported ../data_barang.xlsx using current pupuk data and the original workbook for other stores. Kept the original Excel file.
- Verified all 231 active products with ExcelJS and PostgreSQL read-only queries, checked workbook links, notes, chart and formula results, and verified the public catalog and Posat 5L WebP over HTTP.

## 2026-12-13 - Dewi Foto Copy catalog audit

- Codex checked all 267 active SKUs against Daftar Barang in ../data_barang.xlsx. PostgreSQL and the rendered /katalog cards matched after trimming outer spaces in two Excel cells.
- Kept the workbook and catalog unchanged. The secondary sheet Semua Barang differs on ATK-120, ATK-122, ATK-128 and ATK-249.

## 2026-12-13 - Gemilang Elektronik catalog audit

- Codex verified 252 displayed names against ../data_barang.xlsx, using 247 matching SKU and name pairs from Semua Barang and five additions from Daftar Barang confirmed by the December 10 import record.
- Read-only database and HTTP checks passed. The five additions also matched Excel units and prices. Kept catalog data and Excel unchanged.

## 2026-12-13 - Central Jaya Bangunan catalog names

- Codex updated 141 names by SKU using Daftar Barang in ../data_barang.xlsx. Verified all 454 names in PostgreSQL and on /katalog. Left 40 Excel-only products out of the catalog.
- Confirmed other product fields except update timestamps, other products and the source workbook remained unchanged. Saved the name backup and checked Excel report under backups/bangunan-20261213160854140/.

## 2026-12-13 - Gemilang Elektronik SKU corrections

- Codex matched 35 catalog SKUs to Daftar Barang and moved the three other products occupying required codes to LSK-302, LSK-303 and LSK-304. The external stock links and identifiers remain unchanged.
- Verified 249 exact spreadsheet matches, all 252 rendered cards and the backup and Excel report in backups/elektronik-sku-20261213162013422/. The original workbook remains unchanged.

## 2026-12-15 - OpenRouter - rename Dong Feng to Dompeng (Bangunan)

**Task:** fix the four TOKO BANGUNAN Excel products named "Dong Feng" to "Dompeng" in ../data_barang.xlsx and align related photo filenames.

### Changes
- Renamed BNG-467, BNG-489, BNG-490, BNG-492 in Daftar Barang, Semua Barang, and Tanpa Foto (12 name cells, 4 shared strings) and updated the 12 "Cari Foto di Google" HYPERLINK formulas.
- Renamed ../foto bangunan/"Valve Guide (Botol Klep) Dong Feng 1125.jpeg" to "Valve Guide (Botol Klep) Dompeng 1125.jpeg".
- Renamed ../foto bangunan/"Connecting Rod Bearing dompeng 1110.jpeg" to "Connecting Rod Bearing Dompeng 1110.jpeg".
- Left "Connecting Rod Bearing Ding Dong.jpeg" (BNG-468) untouched.

### Verification
- Backup saved to ignored backups/data-barang-dompeng-20261215124547/data_barang.backup.xlsx with changes.json.
- Edited the xlsx ZIP/XML directly to preserve all 37 entries; Ringkasan chart and drawing remain present.
- Cell-by-cell diff vs backup equals exactly the 24 expected cells; 0 remaining "feng" matches in XML; ExcelJS reopen OK; sheet counts unchanged; renamed photo files exist.
- No database changes (the four SKUs are Excel-only) and no app tests/build for this data-only change.

### Remaining
- Import/sync scripts still default to update_barang_toko.xlsx; point them at data_barang.xlsx only if the 40 Excel-only building SKUs are to be synced.

## 2026-12-15 - Central Jaya Bangunan spare parts

- Codex added 40 products from data_barang.xlsx to the local catalog and imported 39 WebPs. BNG-456 uses a manual price. The user deferred the photo for BNG-492.
- Verified 494 names, 40 new prices and units, all 39 new photos over HTTP and in the browser, and unchanged pre-existing products and source files. The new products are unlinked to external stock. Import records are in backups/bangunan-import-20261215055147719/.

## 2026-12-15 - Central Jaya Bangunan photo-based import

- Codex added 73 products from 114 new Excel rows and skipped 41 with no matching photo in ../foto bangunan. Three new prices are manual. Preserved the supplied BNG-597 name and image and flagged their size discrepancy.
- Verified 567 catalog cards, 73 new prices and photo responses, browser image decoding, and unchanged existing products and source files. The verified two-sheet report and manifests are in backups/bangunan-import-20261215071343298/.

## 2026-12-15 | Public repository and phone preview

- Added a Windows preview launcher for an HTTPS tunnel to the production build using the existing local database. Excluded workbooks, private backups and source photos from new commits and Docker builds.
- Verified TypeScript, 33 tests, the production build, the responsive catalog, a product image and the unauthenticated dashboard redirect. Original local files and local configuration remain on the workstation.
- Added start and stop shortcuts with a local QR page. Rebuilt the two unpublished historical commits containing an Excel workbook for the public branch. The local development branch keeps its original history.
