// Settings for the build scripts and the local server, from environment variables or a local .env file.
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
  userAgent: env.USER_AGENT || "A-Day-On-The-Job/2.0 (career exploration site; data build)",
  // Optional: Claude writes the day scenes during `npm run generate`. Without a key, free templates are used.
  anthropicKey: env.ANTHROPIC_API_KEY || "",
  claudeModel: env.CLAUDE_MODEL || "claude-opus-5-5",
  // Optional: free BLS API key raises the daily limit from 25 to 500 requests.
  blsKey: env.BLS_API_KEY || "",
};
