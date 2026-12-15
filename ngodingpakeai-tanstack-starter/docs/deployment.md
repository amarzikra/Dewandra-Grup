# Hosting the TanStack Start + PostgreSQL starter

Run the app on a Node.js-compatible host connected to a persistent PostgreSQL service. The application's filesystem does not hold your database.

## Production environment

Set private values through your host:

```dotenv
DATABASE_URL=postgresql://user:password@database-host:5432/app
BETTER_AUTH_SECRET=your-random-secret-at-least-32-characters
BETTER_AUTH_URL=https://your-app.example
# Optional direct connection when the runtime URL uses a pooler:
MIGRATION_DATABASE_URL=postgresql://user:password@direct-host:5432/app
# Persistent directory for product photos uploaded at runtime
UPLOAD_DIR=/var/lib/dewandra/uploads
```

Keep provider-required TLS settings. Do not disable certificate verification. The example credentials are placeholders, not defaults.

```sh
npm ci
npm run db:migrate
npm run build
npm start
```

Apply migrations once per release. `MIGRATION_DATABASE_URL` takes precedence only for migration/Drizzle tooling; the app uses `DATABASE_URL`. Use a role with schema permissions for migrations and the permissions needed by your application at runtime. Auth migrations contain `public` tables and a Drizzle migration-history schema.

### Foto produk dan kamera kasir

Foto yang diunggah saat aplikasi berjalan ditulis ke `UPLOAD_DIR/products` bila variabel ini di-set, otherwise ke `public/products`. On a VPS, point `UPLOAD_DIR` to a persistent volume and serve that directory across releases; a fresh build otherwise loses runtime uploads. URLs remain `/products/<name>` and are served by the app route when no built asset matches. Existing photos bundled at build time keep working.

Kamera kasir memerlukan origin HTTPS (atau `localhost`). `http://192.168.x.x` tidak membuka kamera. Set `BETTER_AUTH_URL` ke origin publik yang sama dengan alamat yang dipakai browser, including the port, then restart the app. For a quick phone test without a domain, a tunnel such as `cloudflared tunnel --url http://localhost:3000` works if `BETTER_AUTH_URL` is set to that tunnel origin; prefer a proper TLS reverse proxy on the VPS for ongoing use.

## Docker image

`Dockerfile` builds two targets. The default `runner` target ships `.output/`: Nitro's self-contained node server with every runtime dependency bundled, and nothing else. The `migrator` target installs production dependencies (`pg`, `drizzle-orm`) and adds the committed SQL so a release can migrate before the new app starts.

```sh
docker build -t my-app .
docker build --target migrator -t my-app-migrate .
```

`vite build` bundles the server without running it, so the builder stage needs no database or auth values. Server code validates `process.env` when the first request arrives. Pass real values to the running container; do not put secrets in `--build-arg`, `ENV`, or the image. Only variables prefixed `VITE_` can reach the browser bundle, and the base defines none.

```sh
docker run --rm \
  -e DATABASE_URL="$DATABASE_URL" \
  my-app-migrate

docker run -d -p 3000:3000 \
  -e DATABASE_URL="$DATABASE_URL" \
  -e BETTER_AUTH_SECRET="$BETTER_AUTH_SECRET" \
  -e BETTER_AUTH_URL="https://your-app.example" \
  my-app
```

`BETTER_AUTH_URL` must be the origin browsers actually use, including the port. Cookie-authenticated mutations reject any other origin. Behind a proxy or load balancer, set it to the public URL, not the container address.

The app listens on `PORT` (default `3000`) and `HOST` (default `0.0.0.0`), and runs as the unprivileged `node` user. The `HEALTHCHECK` requests a static asset, so it reports liveness only: a database outage will not restart a healthy process. Add your own readiness probe if your platform needs one that checks PostgreSQL.

Rebuild the image for each release. The image holds no data, so scale it horizontally and keep the connection-pool guidance below in mind. Set `ARG NODE_VERSION` to pin a specific Node.js tag.

## Connection pooling

The app uses a shared node-postgres pool with at most five connections per process and a connection timeout. Development hot reloads reuse that pool. Multiple instances multiply the connection count: use your database provider's recommended pooler and tune the pool size to the deployment. Verify your host supports Node.js and TCP PostgreSQL connections. No Edge-specific driver is included.

## Local Docker versus hosted data

`compose.dev.yaml` is a local convenience. It publishes PostgreSQL on loopback only and stores data in a named volume. `npm run db:down` keeps that volume. Do not delete volumes containing data you need.

Use PostgreSQL backups or your provider's backup service and test restoration. Docker volumes are persistence, not backups. On hosted services, setup does not provision a database or purchase resources; supply an existing connection.

## Backup dan pemulihan

`npm run db:backup` membuat dump SQL di folder `backups/` (diabaikan git). Skrip memakai `pg_dump` dari `DATABASE_URL`; jika tidak ada, skrip memakai container PostgreSQL lokal dari `compose.dev.yaml`.

```sh
npm run db:backup
# contoh: backups/dewandra-2026-11-24T02-00-00-000Z.sql
npm run db:restore -- backups/dewandra-2026-11-24T02-00-00-000Z.sql --force
```

Dump dibuat dengan `--clean --if-exists`, sehingga pemulihan bisa dilakukan ke database yang sudah berisi skema yang sama. `db:restore` hanya berjalan dengan `--force` karena akan menimpa data. Jangan pernah menyimpan file backup atau `DATABASE_URL` di repository.

Untuk lingkungan produksi, siapkan jadwal backup yang sesuai dengan kebutuhan Anda. Workflow `.github/workflows/backup.yml` menjalankan backup tiap hari pukul 02.00 UTC (dan bisa dijalankan manual lewat **Run workflow**) memakai secret `DATABASE_URL`, lalu menyimpan hasilnya sebagai artifact GitHub Actions selama 30 hari. Provider database yang memiliki backup otomatis tetap disarankan; artifact CI bukan pengganti cadangan di lokasi terpisah. Uji pemulihan secara berkala ke database sementara sebelum benar-benar membutuhkannya.

Account emails are not verified by the base. Add an email provider for verification and password recovery when needed. Reassess shared auth rate limiting when scaling to multiple app instances.

References: [Drizzle PostgreSQL](https://orm.drizzle.team/docs/get-started-postgresql), [node-postgres pooling](https://node-postgres.com/features/pooling), [Better Auth Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [PostgreSQL Docker image](https://hub.docker.com/_/postgres).

## Uji lewat ponsel di Windows

Gunakan PowerShell 7.4 atau lebih baru dengan Node.js dan Docker Desktop aktif. Aplikasi dan database lokal harus sudah siap. Dari folder utama, klik dua kali **Buka di HP.cmd**. Pintasan ini mengaktifkan database Docker yang dikelola proyek dan membuka halaman lokal dengan tautan sementara. Jika pustaka pembuat QR bawaan npm tersedia, halaman juga memuat kode QR. Pindai kode dengan kamera ponsel untuk masuk ke katalog. Klik **Matikan akses HP.cmd** untuk menghentikan sesi. Pintasan ini hanya menghentikan server pratinjau dan koneksi Cloudflare.

Untuk menjalankan tanpa pintasan, gunakan perintah dari folder aplikasi berikut.

~~~powershell
npm run db:up
.\scripts\phone-preview.ps1
~~~

Skrip menjalankan hasil build di loopback, memeriksa katalog, lalu menampilkan URL HTTPS sementara dari Cloudflare. Saat pertama dijalankan skrip mengunduh cloudflared resmi dan memeriksa SHA-256. Buka URL yang tercetak di ponsel. Gunakan akun aplikasi yang sudah ada untuk mengakses dasbor. Perintah yang sama menampilkan kembali URL aktif. Jalankan dengan -Rebuild setelah kode berubah.

Siapa pun yang memiliki tautan dapat membuka halaman publik. Pesanan dan perubahan menggunakan database lokal yang sebenarnya. Jaga komputer tetap menyala dan terhubung ke internet. Jangan menerbitkan alamat sementara sebagai domain toko. Sesi berikutnya dapat memperoleh alamat baru. Hentikan akses setelah selesai.

~~~powershell
.\scripts\phone-preview.ps1 -Stop
~~~

File Excel, foto asli, salinan database, dan konfigurasi lokal tidak disimpan dalam repositori. Simpan salinan terpisah sebelum memindahkan aplikasi. Instalasi dari Git memerlukan database yang sudah diisi untuk menampilkan data produk yang sama.
