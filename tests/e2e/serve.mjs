// Serve a built site with the headers from its own _headers file, so the tests run under
// the same Content-Security-Policy and CORS rules as the host: serve.mjs <folder> <port>
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const folder = path.resolve(process.argv[2]);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const rules = [];
for (const line of (await readFile(path.join(folder, "_headers"), "utf8")).split("\n")) {
  if (line.startsWith("  ")) {
    const colon = line.indexOf(":");
    rules.at(-1).headers.push([line.slice(2, colon), line.slice(colon + 1).trim()]);
  } else if (line) {
    rules.push({ path: line, headers: [] });
  }
}

http
  .createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const file = path.join(folder, pathname.endsWith("/") ? `${pathname}index.html` : pathname);
    for (const rule of rules) {
      if (rule.path === "/*" || rule.path === pathname) rule.headers.forEach(([name, value]) => response.setHeader(name, value));
    }
    try {
      if (!file.startsWith(folder + path.sep)) throw new Error("outside the site");
      const body = await readFile(file);
      response.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
      response.end(body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  })
  .listen(Number(process.argv[3]), "127.0.0.1");
