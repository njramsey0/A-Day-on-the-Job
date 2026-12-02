// A Day On The Job: plain Node HTTP server (no framework). Serves the site from /public and a small JSON API.
//   GET /api/jobs?q=&field=&offset=&limit=   search live listings
//   GET /api/jobs/:id                        one listing
//   GET /api/jobs/:id/profile                occupation match, pay, tasks, skills, day scenes, certifications
//   GET /api/status                          source health, data versions, broken links
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { ROOT, config } from "./config.js";
import { ensureFresh, loadSaved, searchJobs, getJob, sourceStatus } from "./sources/index.js";
import { getOccupation, matchTitle, ONET_VERSION } from "./occupations.js";
import { getPay } from "./wages.js";
import { getDayAndCerts } from "./generate/index.js";
import { brokenCerts } from "./certs.js";

const PUBLIC = path.join(ROOT, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}
const json = (res, status, data) => send(res, status, JSON.stringify(data), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, "Forbidden");
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, "Not found", { "Content-Type": "text/plain" });
    send(res, 200, fs.readFileSync(file), {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": path.extname(file) === ".html" ? "no-cache" : "public, max-age=3600",
    });
  });
}

async function profile(job) {
  const match = job.occupation;
  const occ = match ? getOccupation(match.code) : null;
  if (!occ) return { occupation: null };
  const norm = matchTitle(job.title)?.normalized || "";
  const [pay, gen] = await Promise.all([getPay(occ.code), getDayAndCerts(norm, occ, job.title)]);
  return {
    occupation: { code: occ.code, title: occ.title, description: occ.description, field: occ.field, confidence: match.confidence, onetUrl: occ.onetUrl },
    pay, tasks: occ.tasks, skills: occ.skills, day: gen.day, certs: gen.certs, generator: gen.generator,
  };
}

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // ["api", "jobs", id?, "profile"?]
  if (parts[1] === "status") {
    return json(res, 200, { sources: sourceStatus(), onetVersion: ONET_VERSION, generator: config.anthropicKey ? "claude" : "template", brokenCertLinks: brokenCerts() });
  }
  if (parts[1] !== "jobs") return json(res, 404, { error: "Not found" });
  await ensureFresh();
  if (parts.length === 2) {
    const p = url.searchParams;
    const limit = Math.min(100, Math.max(1, Number(p.get("limit")) || 40));
    const result = searchJobs({ q: (p.get("q") || "").slice(0, 100), field: p.get("field") || "All", offset: Math.max(0, Number(p.get("offset")) || 0), limit });
    return json(res, 200, { ...result, sources: sourceStatus() });
  }
  const job = getJob(decodeURIComponent(parts[2]));
  if (!job) return json(res, 404, { error: "This listing is no longer available." });
  if (parts.length === 3) return json(res, 200, { job });
  if (parts[3] === "profile") return json(res, 200, await profile(job));
  return json(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    if (url.pathname === "/healthz") return send(res, 200, "ok");
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "Something went wrong. Please try again." });
  }
});

loadSaved();
server.listen(config.port, config.host, () => {
  console.log(`A Day On The Job running at http://localhost:${config.port}`);
  console.log(`Generator: ${config.anthropicKey ? `Claude (${config.claudeModel}) with template fallback` : "templates (free; set ANTHROPIC_API_KEY to use Claude)"}`);
  ensureFresh().catch(e => console.warn(e.message)); // warm the listings in the background
});
