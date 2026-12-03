// Optional Claude generator, used by `npm run generate` when ANTHROPIC_API_KEY is set; any failure keeps templates.
// Claude writes the day's scenes from the O*NET data and picks certifications from the vetted catalog
// (it cannot invent links, so every link shown has been through the link checker).
import { config } from "./config.js";
import { candidatesFor } from "./certs.js";

let clientPromise = null;
async function client() {
  if (!clientPromise) {
    clientPromise = import("@anthropic-ai/sdk").then(({ default: Anthropic }) => new Anthropic({ apiKey: config.anthropicKey }));
  }
  return clientPromise;
}

const SYSTEM = `You write short, concrete "day in the life" previews for a career exploration site.
Readers are unsure which career path to take, so describe what the work actually looks like hour by hour,
in a way someone new to the field can picture. Keep it general to the occupation, not to any one employer.
Rules:
- Exactly 5 scenes covering one typical workday in order, with realistic clock times for this kind of job (for example "7:00 AM").
- Scene title: 2 to 4 words. Scene text: one or two sentences, second person ("You ..."), plain language, no hype, under 180 characters.
- Base the scenes on the O*NET tasks provided. Do not invent pay, employers, or credentials.
- Choose 1 to 3 certifications from the provided catalog ids that best fit this job, most useful first.
  For each, write one sentence (under 120 characters) on why it helps for this specific job.
- If none of the catalog entries fit, return an empty certs list.`;

export async function generateWithClaude(occ) {
  const candidates = candidatesFor(occ.code, 12);
  const ids = candidates.map(c => c.id);

  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["day", "certs"],
    properties: {
      day: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["time", "title", "text"],
          properties: { time: { type: "string" }, title: { type: "string" }, text: { type: "string" } },
        },
      },
      certs: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["id", "why"],
          properties: { id: ids.length ? { type: "string", enum: ids } : { type: "string" }, why: { type: "string" } },
        },
      },
    },
  };

  const input = {
    occupation: occ.title,
    occupation_description: occ.description,
    top_tasks: occ.tasks.map(([label, task]) => `${label}: ${task}`),
    certification_catalog: candidates.map(c => ({ id: c.id, name: c.name, provider: c.provider, about: c.note })),
  };

  const anthropic = await client();
  const response = await anthropic.beta.messages.create({
    model: config.claudeModel,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(input, null, 2) }],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (response.stop_reason === "max_tokens") throw new Error("Claude response was cut off");
  const text = response.content.filter(b => b.type === "text").map(b => b.text).join("");
  const out = JSON.parse(text);

  // Validate before trusting the output.
  const day = (out.day || []).filter(s => s && s.time && s.title && s.text).slice(0, 5)
    .map(s => ({ time: String(s.time).slice(0, 12), title: String(s.title).slice(0, 60), text: String(s.text).slice(0, 260) }));
  if (day.length < 3) throw new Error("Claude returned too few scenes");
  const certs = (out.certs || []).filter(c => ids.includes(c.id)).slice(0, 3).map(c => ({ id: c.id, why: String(c.why || "").slice(0, 200) }));

  return { day, certs, generator: "claude", model: response.model };
}
