# PROJECT_STATE.md

> Shared current-state memory for Codex, OpenRouter, and any future coding agent.
> Update this file whenever the active implementation state changes materially.

## Snapshot

- **Project:** Dewandra Grup
- **Application:** `ngodingpakeai-tanstack-starter/`
- **Snapshot source:** uploaded repository ZIP inspected on 2026-12-11
- **Active Git branch:** `feature/integrasi-stok`
- **HEAD:** `045c32b` — `chore: nonaktifkan jadwal backup otomatis`
- **Working tree:** **DIRTY / substantial uncommitted work**
- **Verification for this snapshot:** repository inspected statically; application,
  database, unit tests, build, and E2E were **not executed** while creating this file.

## Product Summary

Dewandra Grup is a centralized web application for five stores:

- Rezeki Tani — pupuk & pertanian
- Central Jaya Bangunan — material bangunan
- Dewi Foto Copy — ATK
- Gemilang Elektronik — peralatan listrik
- Kasandra Furniture — furniture

The app combines a public catalog/order flow with authenticated owner/cashier
operations, PostgreSQL persistence, Better Auth, server-side store scoping, and
integration with an external Dewandra/Wanda stock application.

## Current Architecture

- **Frontend/full-stack framework:** TanStack Start + React 19 + Vite/Nitro
- **Database:** PostgreSQL + Drizzle ORM
- **Auth:** Better Auth
- **Validation:** Zod
- **UI:** Tailwind CSS v4 + shadcn/Radix + Motion
- **Tests:** Node test runner + Playwright
- **Runtime stock integration:** external stock app through server-to-server API
- **Local stock SSO:** shared SSO handoff to the stock application
- **Product media:** public `/products/*`; runtime upload persistence can use `UPLOAD_DIR`
- **Current main app folder:** this directory

Important code boundaries remain documented in `AGENTS.md`, `docs/backend.md`,
and `docs/architecture.md`.

## Implemented Baseline

The current codebase already contains, among other things:

- Public home, catalog, checkout, order tracking, company/contact pages.
- Better Auth sign-up/sign-in/session handling.
- Server-side role and store access.
- Owner dashboard.
- Cashier/POS flow.
- Product management.
- Incoming-order management.
- Stock-source linking/synchronization with the external stock app.
- Sales/order/history flows backed by PostgreSQL services.
- User management and activity logging.
- Product import/synchronization scripts for multiple stores.
- Local domain/proxy + SSO handoff to the stock app.
- Product images and upload handling.
- CI, Docker/database setup, migrations, backup/restore scripts.

## Important Recent Git History

Recent commits on the active branch show the stock-integration direction:

1. `045c32b` — disable automatic backup schedule
2. `5900aea` — complete real products and Dewandra operational features
3. `58491b2` — add E2E coverage for stock integration in orders and cashier
4. `2569553` — integrate online-order and cashier stock transactions
5. `e5f6a38` — integrate read-only stock into Dewandra
6. `fb4d9b3` — add local domains and SSO handoff to stock app

`main` is behind this feature branch.

## Current Uncommitted Work

The uploaded snapshot contains a large uncommitted change set. Do **not** assume
these features are finished until they are verified.

### 1. Cashier/POS expansion

Observed changes include:

- discount support on sales,
- manual prices,
- fractional quantities,
- main vs retail/eceran unit mode,
- richer receipt data,
- direct printer state/UI,
- camera recognition integration,
- broader cashier UI changes.

`src/features/sunlit/pages/kasir.page.jsx` is one of the largest changed files.

### 2. Manual price + fractional quantity

New/changed implementation includes:

- `products.price_is_manual`
- numeric quantity columns with 3 decimal places
- server-side manual-price validation
- checkout/catalog/cashier changes
- `src/lib/pricing.ts`
- `tests/sales-pricing.test.mjs`

Migration observed:

- `drizzle/0009_amused_machine_man.sql`

### 3. Retail/eceran unit support

New product fields observed:

- `retail_unit`
- `retail_price`
- `retail_price_is_manual`

Migration observed:

- `drizzle/0010_sturdy_terrax.sql`

Cashier code can create separate cart lines for `utama` and `eceran`.

### 4. Sale discount support

Observed migration:

- `drizzle/0007_late_riptide.sql`
  - adds `sales.discount_amount`

E2E stock-integration test changes include validation that a discount is stored
and that a discount equal to the subtotal is rejected.

### 5. Visual product recognition / camera calibration

New untracked implementation observed:

- `src/db/schema/product-embeddings.ts`
- `src/services/recognition.service.server.ts`
- `src/validators/recognition.ts`
- `src/features/sunlit/pages/kalibrasi.page.jsx`
- `src/features/sunlit/vision/*`
- recognition API routes
- protected `/kalibrasi` route
- `e2e/recognition.spec.ts`
- `tests/recognition.test.mjs`
- MobileNet model asset in `public/models/`

Migration observed:

- `drizzle/0008_certain_moon_knight.sql`
  - creates `product_embeddings`

Current recognition constants show 1024-dimensional embeddings and camera-side
matching with confidence/margin thresholds. Treat thresholds as implementation
details that may still require real-world calibration.

### 6. Thermal receipt printing

New untracked implementation observed:

- `src/features/sunlit/escpos.js`
- `src/features/sunlit/printer.js`
- `src/features/sunlit/receipt-print.jsx`
- `src/features/sunlit/receipt-logo.js`
- `e2e/print-receipt.spec.ts`
- `tests/escpos.test.mjs`

The direct printer path targets an RPP02-style ESC/POS printer over Web Serial
at 9600 baud, with browser print as another path. This needs real hardware/browser
verification before being considered production-complete.

### 7. Product/media/import operational work

There are many modified product images and several new/untracked import/sync
scripts for electronics, photocopy, furniture, pupuk, stock sync, and image
processing. There are also local backup/import artifacts.

Do not bulk-delete these files without first classifying which are source,
generated data, backups, and intentionally local artifacts.

### 8. Deployment/media changes

`docs/deployment.md` has uncommitted notes for:

- persistent `UPLOAD_DIR`
- serving runtime product uploads
- camera HTTPS requirement

These are operationally important and should be reconciled with the final
deployment method.

## Database Migration State in Working Tree

The snapshot contains untracked migrations/meta for:

- `0007_late_riptide.sql` — sale discount
- `0008_certain_moon_knight.sql` — product embeddings
- `0009_amused_machine_man.sql` — fractional stock/qty + manual pricing
- `0010_sturdy_terrax.sql` — retail/eceran unit pricing

Because they are untracked in this snapshot, the next agent must verify:

1. each migration matches the current schema files,
2. migration order is correct,
3. `drizzle/meta/_journal.json` and snapshots are consistent,
4. migrations have been applied to the intended local/test database,
5. no applied migration is rewritten.

## Known Documentation Mismatch

The latest committed workflow `.github/workflows/backup.yml` is manual
(`workflow_dispatch`) because the automatic schedule was disabled. The current
README text still says the workflow runs daily. This documentation is stale and
should be corrected.

## Security / Privacy Note

The uploaded project archive contains a local `.env.local` file. Its values were
not copied into these handoff documents. Treat that file as secret and do not
share or commit it.

## Current Handoff

- **Agent:** Codex
- **Date:** 2026-12-15
- **Task:** Publish the accumulated work without private imports and offer an HTTPS phone preview at no charge.
- **Status:** Build, unit tests, and public HTTPS smoke checks passed. The main branch contains the combined history and Windows phone shortcuts. The original development branch is local only and still contains a private Excel import. Do not push the old branch.
- **Checks:** 33 unit tests, TypeScript, production bundle, 390px phone layout, catalog with 1,351 items, SKU search and image, anonymous dashboard redirect.
- **Scope:** Publish ready-to-use assets and code. Keep original photos, workbooks, backup files, temporary URLs and environment values on the workstation.
- **Next step:** Use the Windows preview script to restart or stop an active test session. Persistent hosting requires a separate deployment.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-15
- **Task:** Import new Central Jaya Bangunan products only when a matching photo exists in ../foto bangunan, using ../data_barang.xlsx.
- **Status:** DONE
- **Result:** Reviewed 114 new SKUs BNG-495 to BNG-608. Added 73 active products with 73 WebP files, including seven unambiguous filename variants. Skipped 41 entire products with no matching photo in ../foto bangunan. No other photo directory was used. Central Jaya Bangunan now has 567 products, 498 with photos. New products remain unlinked to inventory. BNG-534, BNG-536 and BNG-607 use manual prices for blank Excel cells.
- **Files changed:** public/products/<SKU>.webp for each of the 73 SKUs listed in backups/bangunan-import-20261215071343298/import.json. Other local files in that ignored folder are inserted.json and Laporan-Barang-Bangunan.xlsx. Updated PROJECT_STATE.md, TODO.md and CHANGELOG_AI.md. No changes to code, schema, other products, external stock, Excel source or originals. Preserved unrelated pending work.
- **Checks:** db:status and doctor passed. Verified the 114 rows agree across both sheets, old product fingerprints match, all 73 new records are correct, and 41 skipped codes remain absent. Verified 567 cards and 73 prices and photo hashes over HTTP. Browser filter, 73 decoded 600x600 photos and BNG-595 detail passed. Reopened both report tabs and verified all 114 rows. No general suite or build for this data import.
- **Notes:** BNG-597 uses the supplied Bonded Seal photo showing 12 mm where Excel lists 13 mm. BNG-543 and BNG-545 have separate source files with identical contents. Four pre-existing Dompeng names (467, 489, 490, 492) remain unchanged even though the latest Excel says Dong Feng.
- **Next step:** Check the BNG-597 size when confirmed. Use the Dilewati tab for the 41 remaining photos if they are supplied.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-15
- **Task:** Import Central Jaya Bangunan SKUs BNG-455 through BNG-494 and their supplied photos using ../data_barang.xlsx.
- **Status:** DONE
- **Result:** Inserted 40 active products in local PostgreSQL with matching names, categories, prices and units from both Excel sheets. 494 active Central Jaya Bangunan products now include 425 with photos. BNG-456 has a blank price in Excel and uses manual pricing. The user confirmed that BNG-492 should remain without a photo.
- **Images:** 33 originals in ../foto bangunan and six in ../foto pupuk (BNG-464, 476, 479, 480, 483, 489). The Dong Feng 1110 file maps to Dompeng 1110 for BNG-489 per the Excel rename. The three slashes in names of BNG-487, 493 and 494 are ampersands in the corresponding filenames.
- **Files changed:** public/products/BNG-455.webp through BNG-491.webp plus BNG-493.webp and BNG-494.webp, ignored backups/bangunan-import-20261215055147719/import.json and inserted.json, PROJECT_STATE.md, TODO.md and CHANGELOG_AI.md. All original files and unrelated changes preserved. No edits to app code, schema, workbook or external inventory.
- **Tests:** db:status, predev and doctor passed. Verified pre-existing product fingerprints, all 494 catalog names against openpyxl, 40 new records and displayed prices, and all 39 HTTP images against local hashes. Browser filter showed 494 cards, decoded 39 new 600x600 WebPs, confirmed only BNG-492 lacked a new photo, and opened the BNG-489 detail image. No application build or general suite for this data-only change.
- **Next step:** Attach the K173A image when available. The 40 new products are visible but unlinked to external inventory, so ordering remains disabled until linked. Local preview started at http://dewandra.localhost:8080/katalog.

### Previous Handoff

- **Agent:** OpenRouter (opencode)
- **Date:** 2026-12-15
- **Task:** Rename "Dong Feng" to "Dompeng" in ../data_barang.xlsx (TOKO BANGUNAN) and align matching photo filenames in ../foto bangunan.
- **Status:** DONE
- **Result:** Renamed 4 Excel-only TOKO BANGUNAN products across Daftar Barang, Semua Barang, and Tanpa Foto: BNG-467 "Connecting Rod Bearing Dompeng 1110", BNG-489 "Valve Guide (Botol Klep) Dompeng 1110", BNG-490 "Valve Guide (Botol Klep) Dompeng 1125", BNG-492 "Valve Guide (Botol Klep) Dompeng K173A". Updated the 12 matching "Cari Foto di Google" HYPERLINK formulas to Dompeng. Renamed ../foto bangunan/"Valve Guide (Botol Klep) Dong Feng 1125.jpeg" to "...Dompeng 1125.jpeg" and "Connecting Rod Bearing dompeng 1110.jpeg" to "...Dompeng 1110.jpeg" (case-only rename via temp name). Left "Connecting Rod Bearing Ding Dong.jpeg" (BNG-468) untouched.
- **Files changed:** ../data_barang.xlsx; the two renamed photo files in ../foto bangunan; ignored backups/data-barang-dompeng-20261215124547/data_barang.backup.xlsx and changes.json; PROJECT_STATE.md, TODO.md, CHANGELOG_AI.md. WPS was closed gracefully before editing and the workbook was unlocked.
- **Database/schema changes:** none. BNG-467/489/490/492 are Excel-only (outside the 454 imported building catalog); the database has no "Dong Feng" names. No import/sync was run.
- **Checks actually run:** pre-edit backup copied; surgical ZIP/XML edit preserving all 37 workbook entries including Ringkasan chart/drawing; full cell-by-cell diff vs backup equals exactly the 24 expected cells (12 names + 12 link formulas), 0 unexpected changes; raw XML has 0 "feng" matches; ExcelJS reopen OK; sheet names/row/column counts identical; both renamed photo files exist. App tests/build not run (data-only change).
- **Known remaining work:** import/sync scripts still default to update_barang_toko.xlsx, so syncing the 40 Excel-only building SKUs into the app would need the source path pointed at data_barang.xlsx (not requested).
- **Next exact step:** if the Excel-only SKUs are imported later, verify their names read "Dompeng" and link the new photo filenames where needed.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Correct the 35 Gemilang Elektronik catalog SKUs that differ from Daftar Barang in ../data_barang.xlsx.
- **Status:** DONE
- **Result:** Updated 35 local Gemilang Elektronik SKUs to match Daftar Barang by exact product name. Reassigned three conflicting products listed only in Semua Barang, LSK-262 to LSK-302, LSK-263 to LSK-303 and LSK-270 to LSK-304. One transaction updated only products.sku and updated_at. No pending SKU corrections.
- **Files changed:** PROJECT_STATE.md, TODO.md, CHANGELOG_AI.md and ignored backups/elektronik-sku-20261213162013422/sku-before.json and Perubahan-SKU-Gemilang-Elektronik.xlsx. Preserved the source workbook, external stock, app code, schema, photo files and unrelated work.
- **Checks:** db:status and doctor passed. Verified the backup, catalog SKUs, all other product fields and 38 unchanged inventory links in PostgreSQL before and after commit. Verified HTTP 200 and 252 unique electronics cards on /katalog, 249 exact SKU and name matches to Daftar Barang, three reassigned products and all 38 affected prices, units and image URLs. Reopened the 38-row report and confirmed the source workbook hash. No app build for this data change.
- **Next step:** Use the saved mapping for future imports. The external inventory uses the previous SKUs and remains linked by ID. The older Semua Barang SKUs and filenames are unreliable as catalog keys after this change.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Check names displayed for Central Jaya Bangunan against ../data_barang.xlsx and update mismatches only.
- **Status:** DONE
- **Result:** 141 names updated in local PostgreSQL for active bangunan SKUs. The other 313 already matched. All 454 catalog names now match Daftar Barang exactly, including size punctuation and spacing. Semua Barang differs on BNG-169 and BNG-421. BNG-455 through BNG-494 are Excel-only and were outside this rename request.
- **Checks:** db:status and doctor passed. ExcelJS and PostgreSQL matched all 454 SKUs, categories, units and prices before the rename. Verified the backup, committed names, unchanged product data outside the 141 names and update timestamps, and unchanged workbook hash. openpyxl matched every rendered Central Jaya Bangunan card on /katalog (HTTP 200). Reopened and verified both report sheets. No app build for this data change.
- **Files changed:** PROJECT_STATE.md, TODO.md, CHANGELOG_AI.md and ignored backups/bangunan-20261213160854140/names.json and Pemeriksaan-Nama-Bangunan.xlsx. No changes to code, schema, source Excel, photos or external stock. Preserved unrelated work.
- **Next step:** No pending name corrections. Only add the 40 Excel-only SKUs if requested.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Check Gemilang Elektronik catalog names by SKU against ../data_barang.xlsx and correct differences.
- **Status:** DONE
- **Result:** All 252 displayed names match the workbook. Semua Barang has 247 matching SKU and name pairs. The other five names are in Daftar Barang. The December 10 electronics import recorded LSK-262 through LSK-265 as LSK-297 through LSK-300 and LSK-272 as LSK-301 for those additions.
- **Checks:** db:status and doctor passed. ExcelJS and a read-only PostgreSQL query agreed with openpyxl and all 252 Gemilang Elektronik cards on /katalog (HTTP 200). The five additions also match their Excel units and prices. Workbook hash unchanged.
- **Files changed:** PROJECT_STATE.md, TODO.md and CHANGELOG_AI.md only. No edits to application code, catalog records, stock, schema or workbook. No build for this data audit. Preserved the ongoing building store audit and unrelated pending work.
- **Next step:** No renames pending. For future comparisons, 35 names have different SKUs in Daftar Barang and the catalog. Preserve the existing electronics import mapping.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Compare Dewi Foto Copy names against ../data_barang.xlsx and rename mismatches.
- **Status:** DONE
- **Result:** All 267 active SKUs match Daftar Barang after trimming outer spaces on ATK-128 and ATK-164. The sync script prioritizes that sheet. Semua Barang differs on ATK-120, ATK-122, ATK-128 and ATK-249.
- **Checks:** db:status and doctor passed. ExcelJS matched a read-only PostgreSQL query. openpyxl matched all 267 rendered Dewi Foto Copy cards on /katalog (HTTP 200). Workbook hash unchanged.
- **Files changed:** PROJECT_STATE.md, TODO.md and CHANGELOG_AI.md only. No catalog, workbook, schema or application changes. Existing work left intact. No build run for this data audit.
- **Next step:** No catalog update pending. Use Daftar Barang for ATK names if the sheets still differ.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Rename Gambas Hanoman F1, remove only Kurnia from the active catalog, refresh Posat 5L and export data_barang.xlsx.
- **Status:** DONE
- **Local changes:** PUP-140 is Gambas Hanoman F1. PUP-217 (Kurnia) was deactivated for the catalog only. PUP-114 (kurnia organik) remains active. Replaced public/products/PUP-250.webp from ../foto pupuk/herbisida Posat 5L.jpeg. Preserved Posat 1L, Grandia Gambas, all other products and external stock. Local backup in backups/pupuk-20261213153502163/.
- **Export:** ../data_barang.xlsx uses the existing five-sheet layout. Its 231 active Rezeki Tani products, prices, units, clickable photo links and four manual prices reflect PostgreSQL. Eleven previous nonempty unit differences are cell notes. Other stores retain the source workbook values and links. The original ../update_barang_toko.xlsx is unchanged and is not current for Rezeki Tani.
- **Checks:** db:status and doctor passed. Verified /katalog and the actual Posat response over HTTP, unchanged fingerprints for unrelated products, ExcelJS read-only comparisons of all active pupuk rows and openpyxl checks of cached formulas, chart, links, other stores and source hash. No bulk sync, schema changes, app code edits or build. Existing unrelated work left intact.
- **Files changed:** ../data_barang.xlsx, public/products/PUP-250.webp, the ignored backup above, PROJECT_STATE.md, TODO.md, CHANGELOG_AI.md.
- **Next step:** use data_barang.xlsx for the next requested Rezeki Tani review. The four other stores are workbook records and may differ from their live catalogs.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-13
- **Task:** Update the requested Rezeki Tani catalog records and photos.
- **Status:** DONE
- **Completed:** Read ../update_barang_toko.xlsx. Refreshed six WebP files from ../foto pupuk. Changed PUP-068 to Medivac al (tempat makan ayam besar), PUP-069 to Grow Chicks (tempat minum ayam kecil), and PUP-041 to Rp35,000. The user confirmed the Grow Chicks filename. Its label reads VITA CHICKS 800 ML.
- **Local database:** Removed PUP-070 (Medival) and PUP-080 (Kinclong 1 liter) after checking references. Two local inventory links cascaded. No purchases, sales, orders, stock movements, or embeddings referenced either ID. 232 local pupuk products remain, including Kinclong 5L. No schema or external stock changes.
- **Files changed:** public/products/PUP-068.webp, PUP-069.webp, PUP-196.webp, PUP-245.webp, PUP-253.webp and PUP-254.webp in the same directory. Local backup of previous photos, product rows and affected links in backups/pupuk-20261213152319696/. Updated PROJECT_STATE.md, TODO.md and CHANGELOG_AI.md. Other pending work left intact.
- **Checks:** npm run db:status healthy, npm run doctor passed. Verified the committed database rows, unchanged fingerprints for all other products, unchanged workbook hash and HTTP 200 from /katalog. Six HTTP images matched the WebPs generated from the source files. Checked the names, displayed price and absence of both deleted records in the catalog. No application code or schema changed. No build or general test suite run.
- **Next step:** Before a future bulk sync, reconcile the old Medoxy-L name in the workbook with Medivac al. The user requested catalog and database changes only. The workbook remains untouched.

### Previous Handoff

- **Agent:** OpenRouter (opencode)
- **Date:** 2026-12-13
- **Task:** diagnose and improve the "katalog tidak bisa dimuat" error reported by the user.
- **Status:** DONE
- **Diagnosis:** `/katalog` returned HTTP 500 because the loader query on `stores` failed while PostgreSQL was unreachable. The raw Drizzle `Failed query` text was exposed by the route error boundary.
- **Completed:** added an `errorComponent` to `/_public/katalog` that shows a clear Indonesian message ("Katalog belum dapat dimuat") with a "Coba lagi" button that calls `router.invalidate()`. No data/service semantics were changed.
- **Files changed:** `src/routes/_public/katalog.tsx`; this handoff, TODO, and changelog.
- **Database/schema changes:** none. Existing uncommitted migration and product work was left untouched.
- **Checks actually run:** `npm run lint` -> PASS; `npm run typecheck` -> PASS; `npm run build` -> PASS; `curl /katalog` with DB down -> friendly error state with expected message and retry button; `npm run db:up` -> PostgreSQL container Healthy; `curl /katalog` with DB healthy -> HTTP 200 with product grid ("Menampilkan ... barang").
- **Known problems:** Docker Desktop repeatedly stops between tool sessions here, so the dev server and database need restarting after each session break. Its frontend also crashed with a GPU/network-service error; launching `Docker Desktop.exe --disable-gpu` made the engine start reliably in this environment. `/katalog` still returns HTTP 500 while PostgreSQL is down; only the user-facing presentation is now clear.
- **Next exact step:** optionally apply the same error state to `/_protected/katalog-pemilik` and `/kasir`.

### Previous Handoff

- **Agent:** Codex
- **Date:** 2026-12-12
- **Task:** synchronize the Central Jaya Bangunan product catalog, product photos, and building workbook.
- **Status:** DONE
- **Completed:** read update_barang_toko_bangunan.xlsx; matched all 454 BNG SKUs to workbook name, unit, category, main price, and retail-price fields; added 282 SKUs and reconciled the existing 172 in store bangunan; linked 386 product photos from foto bangunan, including 28 clear filename aliases; generated 386 public/products/BNG-*.webp assets; marked all 68 products without a source photo gray in the workbook and refreshed the building rows in Tanpa Foto.
- **Files changed:** ../update_barang_toko_bangunan.xlsx; public/products/BNG-*.webp; this handoff, TODO, and changelog. The original workbook backup is ../update_barang_toko_bangunan.backup-20261212-143855.xlsx.
- **Database changes:** only store bangunan; 454 BNG catalog records now match the workbook. Three main prices remain manual because the Excel price cells are blank; 64 retail units were synced, including 42 priced and 22 manual retail prices. Stock quantities and other stores were not changed.
- **Important findings:** 57 workbook rows already had gray marks, all still lacked a matched photo; 11 additional missing-photo rows were marked. Two files remain unassigned because their size/type does not clearly match a catalog item: Paku 1 cm.jpeg and Selang benang 1 rol 1,2.jpeg.
- **Checks actually run:** npm run db:status reported the local PostgreSQL container healthy; workbook ZIP/openpyxl checks confirmed 454 products, 386 photo references, 68 gray marks, and 68 building rows in Tanpa Foto; ExcelJS/PostgreSQL readback reconciled all 454 catalog rows with zero field mismatches; all 386 BNG image files exist. Application tests and build were not run.
- **Known remaining work:** 68 products have no matching image in foto bangunan; the workbook marks them gray.
- **Next exact step:** when their photos are added or confirmed, match the 68 items and clear their gray marks. Confirm the two unassigned files before linking them.

## Handoff Template for Future Agents

Replace/update this section when work continues:

```md
### Current Handoff

Agent: Codex | OpenRouter:<model> | other
Date:
Task:
Status: IN_PROGRESS | BLOCKED | READY_FOR_VERIFY | DONE

Completed:
- ...

Currently working on:
- ...

Files changed:
- ...

Database/schema changes:
- ...

Important findings:
- ...

Tests/checks actually run:
- `command` -> PASS / FAIL / NOT RUN

Known problems:
- ...

Next exact step:
1. ...
2. ...
```
