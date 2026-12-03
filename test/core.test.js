// Offline tests for the data pipeline and the built site data. Run: npm test  (after npm run build)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.ANTHROPIC_API_KEY = "";
const { ROOT } = await import("../lib/config.js");
const { parseBls, seriesId, socOf, payText } = await import("../lib/bls.js");
const { templateDay, clock, generateWithTemplates } = await import("../lib/templates.js");
const { candidatesFor } = await import("../lib/certs.js");
const finder = await import("../public/js/search.js");

const json = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const onet = json("data/onet.json").occupations;
const occ = (code) => ({ code, title: onet[code].t, description: onet[code].d, tasks: onet[code].tasks });
const careers = json("public/data/careers.json");
const meta = json("public/data/meta.json");

test("BLS OEWS series ids, parsing and pay text", () => {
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
  assert.equal(parsed["111011"].p75TopCoded, true);
  assert.equal(payText(parsed["291141"]), "$76k to $113k");
  assert.equal(payText(null), null);
});

test("template day has five ordered scenes in the field's schedule", () => {
  const nurse = templateDay(occ("29-1141.00"));
  assert.equal(nurse.length, 5);
  assert.equal(nurse[0].time, "7:00 AM");
  assert.equal(nurse[0].title, "Shift handoff");
  assert.ok(nurse[1].text.startsWith("You "));
  assert.equal(templateDay(occ("29-2072.00"))[0].time, "9:00 AM"); // not patient-facing, keeps office hours
  assert.equal(clock(13 * 60 + 5), "1:05 PM");
  assert.equal(clock(0), "12:00 AM");
  const g = generateWithTemplates(occ("47-2111.00"));
  assert.equal(g.generator, "template");
  assert.ok(g.certs.length >= 1);
});

test("certification candidates prefer the most specific match", () => {
  assert.equal(candidatesFor("29-1141.00")[0].id, "nclex-rn");
  assert.equal(candidatesFor("53-3032.00")[0].id, "cdl");
  assert.ok(candidatesFor("35-2014.00").some((c) => c.id === "servsafe-fh"));
});

test("O*NET build has interests, education, preparation and related careers", () => {
  const rn = onet["29-1141.00"];
  assert.ok(rn.interests.includes("S"));
  assert.ok(rn.edu.length >= 1 && rn.edu[0][1] > 0);
  assert.ok([2, 3, 4, 5].includes(rn.z));
  assert.ok(rn.rel.length >= 3 && rn.rel.every((c) => onet[c]));
  assert.ok(rn.tasks.every(([label, task]) => label && task && !/\s(or|and)$/.test(label)));
});

test("built site data is complete and consistent", () => {
  assert.equal(careers.length, Object.keys(onet).length);
  assert.equal(meta.careers, careers.length);
  for (const z of [2, 3, 4, 5]) assert.ok(meta.prep[z].level && meta.prep[z].education);
  const ids = new Set(careers.map((c) => c.id));
  const shards = {};
  for (const c of careers) {
    assert.match(c.id, /^\d\d-\d{4}-\d\d$/);
    assert.ok(c.t && c.b && c.f && c.f !== "Other", c.id);
    const d = (shards[c.id.slice(0, 2)] ||= json(`public/data/details/${c.id.slice(0, 2)}.json`))[c.id];
    assert.ok(d, `detail for ${c.id}`);
    assert.equal(d.day.length, 5, c.id);
    assert.ok(d.tasks.length >= 1, c.id);
    for (const r of d.rel) assert.ok(ids.has(r), `${c.id} related ${r}`);
    for (const x of d.certs) {
      assert.match(x.url, /^https:\/\//);
      assert.notEqual(x.link, "broken");
    }
  }
  // No employer- or location-specific content in the site data
  const sample = JSON.stringify(shards["29"]);
  assert.ok(!/"(company|location|apply|salaryText)"/.test(sample));
});

test("search finds careers by official and everyday titles", () => {
  const titles = json("public/data/titles.json");
  finder.index(careers, titles);
  const top = (q) => careers[[...finder.search(q)].sort((a, b) => b[1].score - a[1].score)[0][0]];
  assert.equal(top("registered nurse").t, "Registered Nurses");
  assert.equal(top("electrician").t, "Electricians");
  assert.equal(top("RN").t, "Registered Nurses");
  assert.equal(top("software engineer").t, "Software Developers");
  assert.match(top("truck driver").t, /Truck Drivers/);
  assert.equal(finder.search("  "), null);
  assert.equal(finder.search("zzzzqqq").size, 0);
});
