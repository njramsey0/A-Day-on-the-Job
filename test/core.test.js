// Offline tests for the data pipeline. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "jobday-test-"));
process.env.ANTHROPIC_API_KEY = "";

const { normalizeTitle, htmlToText } = await import("../server/lib/text.js");
const { matchTitle, getOccupation, fieldFor } = await import("../server/occupations.js");
const { parseBls, seriesId, socOf } = await import("../server/wages.js");
const { templateDay, clock } = await import("../server/generate/templates.js");
const { getDayAndCerts } = await import("../server/generate/index.js");
const { candidatesFor } = await import("../server/certs.js");
const { money } = await import("../server/sources/index.js");

test("normalizeTitle strips level, gender tags, locations and translates German", () => {
  assert.equal(normalizeTitle("Senior Software Engineer (m/w/d) - Berlin"), "software developer");
  assert.equal(normalizeTitle("Registered Nurse - ICU Nights"), "registered nurse");
  assert.equal(normalizeTitle("Elektriker (m/w/d)"), "electrician");
  assert.equal(normalizeTitle("Desarrollador Frontend"), "developer frontend");
});

test("htmlToText decodes entities and drops tags", () => {
  assert.equal(htmlToText("<p>Tom &amp; Jerry&hellip;</p><script>x()</script>"), "Tom & Jerry…");
});

test("common titles match the expected O*NET occupation", () => {
  const cases = {
    "Registered Nurse": "29-1141.00",
    "Electrician Apprentice": "47-2111.00",
    "CDL-A Truck Driver": "53-3032.00",
    "Senior Accountant": "13-2011.00",
    "Graphic Designer (Contract)": "27-1024.00",
    "Staff Software Engineer, Payments": "15-1252.00",
    "Data Analyst": "15-2051.00",
  };
  for (const [title, code] of Object.entries(cases)) {
    const m = matchTitle(title);
    assert.equal(m?.code, code, `${title} -> ${m?.title}`);
    assert.ok(m.confidence >= 0.6);
  }
  assert.equal(matchTitle(""), null);
});

test("occupation records carry tasks and skills; fields map from SOC groups", () => {
  const o = getOccupation("29-1141.00");
  assert.equal(o.field, "Healthcare");
  assert.ok(o.tasks.length >= 4 && o.tasks.every(([label, task]) => label && task));
  assert.ok(o.skills.length >= 3);
  assert.equal(fieldFor("47-2111.00"), "Skilled trades");
});

test("BLS OEWS series ids and parsing", () => {
  assert.equal(socOf("29-1141.00"), "291141");
  assert.equal(seriesId("291141", "13"), "OEUN000000000000029114113");
  const parsed = parseBls({
    Results: { series: [
      { seriesID: "OEUN000000000000029114112", data: [{ year: "2024", period: "A01", value: "76010" }] },
      { seriesID: "OEUN000000000000029114113", data: [{ year: "2024", period: "A01", value: "93600" }] },
      { seriesID: "OEUN000000000000029114114", data: [{ year: "2024", period: "A01", value: "113220" }] },
      { seriesID: "OEUN000000000000011101114", data: [{ year: "2024", period: "A01", value: "-" }] },
    ] },
  });
  assert.deepEqual(parsed["291141"], { year: 2024, p25: 76010, median: 93600, p75: 113220 });
  assert.equal(parsed["111011"].p75, null);
  assert.equal(parsed["111011"].p75TopCoded, true);
});

test("template day has five ordered scenes in the field's schedule", () => {
  const nurse = templateDay(getOccupation("29-1141.00"));
  assert.equal(nurse.length, 5);
  assert.equal(nurse[0].time, "7:00 AM");
  assert.equal(nurse[0].title, "Shift handoff");
  assert.ok(nurse[1].text.startsWith("You "));
  const records = templateDay(getOccupation("29-2072.00"));
  assert.equal(records[0].time, "9:00 AM"); // not patient-facing, keeps office hours
  assert.equal(clock(13 * 60 + 5), "1:05 PM");
  assert.equal(clock(0), "12:00 AM");
});

test("certification candidates prefer the most specific match", () => {
  assert.equal(candidatesFor("29-1141.00")[0].id, "nclex-rn");
  assert.equal(candidatesFor("53-3032.00")[0].id, "cdl");
  assert.ok(candidatesFor("35-2014.00").some(c => c.id === "servsafe-fh"));
});

test("generated content is cached once per title", async () => {
  const occ = getOccupation("47-2111.00");
  const first = await getDayAndCerts("electrician", occ, "Electrician");
  assert.equal(first.cached, false);
  assert.equal(first.generator, "template");
  assert.equal(first.day.length, 5);
  assert.ok(first.certs.length >= 1 && first.certs.every(c => c.url.startsWith("https://")));
  const second = await getDayAndCerts("electrician", occ, "Electrician");
  assert.equal(second.cached, true);
  assert.deepEqual(second.day, first.day);
});

test("money formatting", () => {
  assert.equal(money(62000), "$62k");
  assert.equal(money(950, "EUR"), "€950");
});
