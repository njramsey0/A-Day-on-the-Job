// Writes the day-in-the-life scenes and certification picks for every career, once, into data/generated.json.
// Free templates by default; Claude when ANTHROPIC_API_KEY is set. Re-running only fills in what is missing,
// and upgrades template entries to Claude once a key is available.
// Usage: npm run generate        (add --force to regenerate everything)
import fs from "node:fs";
import path from "node:path";
import { ROOT, config } from "../lib/config.js";
import { generateWithTemplates } from "../lib/templates.js";
import { generateWithClaude } from "../lib/claude.js";

const onet = JSON.parse(fs.readFileSync(path.join(ROOT, "data/onet.json"), "utf8")).occupations;
const file = path.join(ROOT, "data/generated.json");
const force = process.argv.includes("--force");
const store = !force && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const useClaude = !!config.anthropicKey;

const careers = Object.entries(onet).map(([code, o]) => ({ code, title: o.t, description: o.d, tasks: o.tasks }));
const todo = careers.filter((c) => !store[c.code] || (useClaude && store[c.code].generator === "template"));
console.log(`${careers.length} careers, ${todo.length} to generate with ${useClaude ? `Claude (${config.claudeModel}), templates as fallback` : "templates (free)"}`);

const save = () => fs.writeFileSync(file, JSON.stringify(store, null, 0).replace(/},"/g, '},\n"'));
let done = 0, failed = 0;
async function one(c) {
  let result = null;
  if (useClaude) {
    try { result = await generateWithClaude(c); }
    catch (e) { failed++; if (failed <= 5) console.warn(`\n  Claude failed for ${c.title}: ${e.message}`); }
  }
  if (!result && !store[c.code]) result = generateWithTemplates(c);
  if (result) store[c.code] = { ...result, createdAt: new Date().toISOString() };
  if (++done % 25 === 0) { save(); process.stdout.write(`\r${done}/${todo.length}`); }
}

// A few at a time when calling Claude; templates are instant.
const queue = [...todo];
await Promise.all(Array.from({ length: useClaude ? 4 : 1 }, async () => { while (queue.length) await one(queue.shift()); }));
save();
const count = (g) => Object.values(store).filter((x) => x.generator === g).length;
console.log(`\rSaved data/generated.json: ${count("claude")} by Claude, ${count("template")} by templates${failed ? `, ${failed} Claude failures (kept templates)` : ""}.`);
