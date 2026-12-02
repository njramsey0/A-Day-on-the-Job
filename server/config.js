// All settings come from environment variables (optionally loaded from a local .env file).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Tiny .env loader so no extra dependency is needed. Real environment variables win.
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const env = process.env;
export const config = {
  port: Number(env.PORT) || 3000,
  host: env.HOST || "0.0.0.0",
  cacheDir: path.resolve(ROOT, env.CACHE_DIR || "data/cache"),
  userAgent: env.USER_AGENT || "A-Day-On-The-Job/1.0 (job listings preview site)",

  // Optional: Claude generation. Without a key the free template generator is used.
  anthropicKey: env.ANTHROPIC_API_KEY || "",
  claudeModel: env.CLAUDE_MODEL || "claude-opus-5-5",

  // Optional: BLS API v2 key (free registration) raises the daily limit from 25 to 500 requests.
  blsKey: env.BLS_API_KEY || "",

  // Optional: Adzuna job listings (free developer key).
  adzunaAppId: env.ADZUNA_APP_ID || "",
  adzunaAppKey: env.ADZUNA_APP_KEY || "",
  adzunaCountry: env.ADZUNA_COUNTRY || "us",

  // Comma-separated source ids to turn off, e.g. DISABLE_SOURCES=themuse,himalayas
  disabledSources: new Set((env.DISABLE_SOURCES || "").split(",").map(s => s.trim()).filter(Boolean)),
};
