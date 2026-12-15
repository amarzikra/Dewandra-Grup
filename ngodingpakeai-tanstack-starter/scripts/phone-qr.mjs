// Render the live preview address locally. Never send it to a QR service.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";

const folder = join(process.env.LOCALAPPDATA, "DewandraGrup", "phone-preview");
const { url } = JSON.parse(readFileSync(join(folder, "preview.json"), "utf8"));
if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(url)) {
  throw new Error("Alamat pratinjau tidak valid.");
}
const catalog = url + "/katalog";
const npmRoot = join(dirname(process.execPath), "node_modules", "npm");
const fromNpm = createRequire(join(npmRoot, "package.json"));
let qr = "";
try {
  // Optional copy included with some Node.js distributions.
  const QRCode = fromNpm("qrcode-terminal/vendor/QRCode");
  const level = fromNpm("qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel");
  const code = new QRCode(-1, level.M);
  code.addData(catalog);
  code.make();
  const size = code.getModuleCount();
  const cells = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (code.isDark(y, x)) cells.push("M" + x + " " + y + "h1v1h-1z");
    }
  }
  qr = '<svg style="max-width:' + (size + 8) * 8 + 'px" role="img" aria-label="Kode QR katalog" viewBox="-4 -4 ' +
    (size + 8) + ' ' + (size + 8) + '" shape-rendering="crispEdges">' +
    '<rect x="-4" y="-4" width="100%" height="100%" fill="white"/>' +
    '<path fill="#0d2336" d="' + cells.join("") + '"/></svg>';
} catch {
  console.warn("Kode QR tidak tersedia. Gunakan tautan katalog.");
}
const str = [
  '<!doctype html><html lang="id"><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>Akses HP | Dewandra Grup</title><style>',
  '*{box-sizing:border-box}body{background:#edf3f5;color:#12304a;margin:0;font:16px/1.5 "Segoe UI",sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px}',
  'main{background:white;border-radius:20px;padding:30px 32px;width:min(100%,480px);text-align:center;border-top:6px solid #14756d;box-shadow:0 12px 40px #12304a12}',
  'b{letter-spacing:2px;color:#126961;font-size:.82rem}h1{font-size:1.52rem;margin:8px 0}a{color:#085b88;overflow-wrap:anywhere}',
  'svg{display:block;width:100%;margin:8px auto}a.btn{display:block;background:#0b7068;border-radius:10px;padding:11px;text-decoration:none;color:white;font-weight:600;margin:15px 0}p{color:#486176;font-size:.92rem;margin:14px 0 0}',
  '</style><main><b>DEWANDRA GRUP</b><h1>' + (qr ? 'Pindai dengan kamera HP' : 'Katalog di HP') + '</h1>',
  qr,
  '<a class="btn" href="' + catalog + '">Buka katalog</a>',
  '<a href="' + url + '">' + url + '</a>',
  '<p>Tautan uji ini aktif selama komputer, Docker, dan koneksi internet tetap menyala. Pesanan masuk ke sistem toko yang sebenarnya.</p>',
  '</main></html>',
].join("");
const target = join(folder, "akses-hp.html");
writeFileSync(target + ".tmp", str, "utf8");
renameSync(target + ".tmp", target);
console.log(pathToFileURL(target).href);
