import { createServer } from "node:http";
import httpProxy from "http-proxy";

const port = Number(process.env.DEV_PROXY_PORT || 8080);
const targets = new Map([
  [
    "dewandra.localhost",
    process.env.DEV_PROXY_DEWANDRA_TARGET || "http://localhost:3000",
  ],
  [
    "stok.dewandra.localhost",
    process.env.DEV_PROXY_STOK_TARGET || "http://localhost:3001",
  ],
]);

function isLoopback(request) {
  const address = request.socket.remoteAddress;
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  );
}

function targetFor(request) {
  const host = (request.headers.host || "").split(":")[0].toLowerCase();
  return targets.get(host);
}

const proxy = httpProxy.createProxyServer({
  changeOrigin: false,
  xfwd: true,
  ws: true,
});

proxy.on("error", (error, request, response) => {
  console.error(`Proxy gagal: ${error.message}`);
  if (typeof response?.writeHead === "function" && !response.headersSent) {
    response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    response.end(
      "Aplikasi tujuan belum berjalan. Nyalakan dev server lalu coba lagi.\n",
    );
  } else {
    response?.destroy?.();
  }
});

const server = createServer((request, response) => {
  if (!isLoopback(request)) {
    response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    response.end("Proxy ini hanya menerima koneksi dari komputer lokal.\n");
    return;
  }

  const target = targetFor(request);
  if (!target) {
    response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    response.end(
      `<!doctype html><html lang="id"><meta charset="utf-8"><title>Domain lokal</title><body style="font-family:system-ui;max-width:42rem;margin:4rem auto;padding:0 1.5rem;line-height:1.6"><h1>Domain lokal belum dikenal</h1><p>Gunakan salah satu alamat berikut:</p><ul><li><a href="http://dewandra.localhost:${port}">http://dewandra.localhost:${port}</a></li><li><a href="http://stok.dewandra.localhost:${port}">http://stok.dewandra.localhost:${port}</a></li></ul></body></html>`,
    );
    return;
  }

  proxy.web(request, response, { target });
});

server.on("upgrade", (request, socket, head) => {
  if (!isLoopback(request)) {
    socket.destroy();
    return;
  }
  const target = targetFor(request);
  if (!target) {
    socket.destroy();
    return;
  }
  proxy.ws(request, socket, head, { target });
});

server.listen(port, () => {
  console.log(`Proxy lokal aktif di port ${port}`);
  console.log(
    `  http://dewandra.localhost:${port} -> ${targets.get("dewandra.localhost")}`,
  );
  console.log(
    `  http://stok.dewandra.localhost:${port} -> ${targets.get("stok.dewandra.localhost")}`,
  );
});
