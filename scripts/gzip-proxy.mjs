// Stands in for the reverse proxy in front of Kgosi in production, which
// gzips what the app sends (the app itself runs with `compress: false`, see
// next.config.ts). The speed check measures pages through this, so it sees
// the bytes a shopper's phone would really download. Usage:
//   node scripts/gzip-proxy.mjs <listen-port> <app-port>
// Only for CI on 127.0.0.1; it passes every request on unchanged.
import http from "node:http";
import zlib from "node:zlib";

const [listenPort, appPort] = process.argv.slice(2).map(Number);
if (!listenPort || !appPort) {
  console.error("usage: node scripts/gzip-proxy.mjs <listen-port> <app-port>");
  process.exit(1);
}

// What Traefik's compress middleware gzips by default: text, scripts, JSON
// and SVG. Pictures and fonts are already compressed.
const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml)/;

http
  .createServer((req, res) => {
    const upstream = http.request(
      { host: "127.0.0.1", port: appPort, method: req.method, path: req.url, headers: req.headers },
      (up) => {
        const type = String(up.headers["content-type"] ?? "");
        const wantsGzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
        if (!wantsGzip || up.headers["content-encoding"] || !COMPRESSIBLE.test(type) || req.method === "HEAD") {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
          return;
        }
        const headers = { ...up.headers, "content-encoding": "gzip", vary: up.headers.vary ? `${up.headers.vary}, Accept-Encoding` : "Accept-Encoding" };
        delete headers["content-length"];
        res.writeHead(up.statusCode ?? 502, headers);
        // Flush as the app streams, so a streamed page arrives in parts as it would.
        const gz = zlib.createGzip({ flush: zlib.constants.Z_SYNC_FLUSH });
        up.pipe(gz).pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  })
  .listen(listenPort, "127.0.0.1", () => console.log(`gzip proxy on ${listenPort} -> ${appPort}`));
