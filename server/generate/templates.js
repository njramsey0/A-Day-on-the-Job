// Free, rule-based generator. Builds a five-scene day from the occupation's O*NET tasks and
// a typical schedule for its field, and picks certifications from the catalog.
import { candidatesFor } from "../certs.js";

// Shift start (minutes after midnight), opening scene and closing scene per SOC major group.
const OFFICE = {
  start: 9 * 60,
  open: ["Plan the day", "You catch up on messages, check your calendar, and set priorities for the day."],
  close: ["Wrap up", "You update your notes, answer open questions, and plan tomorrow's work."],
};
const SCHEDULES = {
  "29": { start: 7 * 60, open: ["Shift handoff", "You get a briefing from the outgoing team on each patient, including changes, concerns, and pending tests."], close: ["Handoff and notes", "You finish your documentation and brief the next shift before heading out."] },
  "31": { start: 7 * 60, open: ["Shift handoff", "You get updates on the people you will care for today and review the schedule."], close: ["Handoff and notes", "You record what you did and brief the next shift."] },
  "47": { start: 6 * 60 + 30, open: ["Plan the job", "You review the day's work orders and load the tools and materials you will need."], close: ["Clean up and sign off", "You tidy the site, put tools away, and walk the customer or supervisor through the finished work."] },
  "49": { start: 7 * 60, open: ["Plan the work", "You review service tickets and gather the parts and tools for the day."], close: ["Clean up and sign off", "You close out tickets, clean the work area, and note anything that needs follow-up."] },
  "35": { start: 10 * 60, open: ["Prep and setup", "You stock your station and get ingredients and supplies ready before service."], close: ["Close down", "You clean equipment, label and store food, and reset for tomorrow."] },
  "53": { start: 5 * 60 + 30, open: ["Pre-trip check", "You inspect your vehicle or equipment and review the day's route and schedule."], close: ["Log and wrap up", "You complete your logs and paperwork and secure your vehicle or equipment."] },
  "25": { start: 7 * 60 + 30, open: ["Prep for the day", "You set up materials and review today's plans before students arrive."], close: ["Grading and planning", "You review student work, reply to messages, and prepare for tomorrow."] },
  "33": { start: 7 * 60, open: ["Shift briefing", "You get updates from the previous shift and review assignments and alerts."], close: ["Reports and handoff", "You write up what happened and brief the next shift."] },
  "51": { start: 6 * 60, open: ["Start-up and safety check", "You check machines, put on safety gear, and review the production schedule."], close: ["Shutdown and records", "You record output, clean your area, and report any equipment issues."] },
  "37": { start: 6 * 60, open: ["Get assignments", "You check the day's work list and load the equipment and supplies you need."], close: ["Clean up", "You clean and store equipment and note anything that needs attention tomorrow."] },
  "39": { start: 9 * 60, open: ["Get ready for clients", "You review today's appointments and prepare your space and supplies."], close: ["Wrap up", "You clean up, restock, and confirm tomorrow's appointments."] },
  "41": { start: 8 * 60 + 30, open: ["Plan the pipeline", "You review leads, follow-ups, and targets for the day."], close: ["Update records", "You log calls and deals and line up tomorrow's follow-ups."] },
  "45": { start: 5 * 60 + 30, open: ["Early start", "You check animals, crops, or equipment and plan the day's work around the weather."], close: ["Secure and record", "You put equipment away and record what was done."] },
};
// Minutes after the start of the shift for each of the five scenes.
const OFFSETS = [0, 90, 240, 360, 510];

export function clock(min) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// O*NET tasks are imperative ("Record patients' medical information"), so "You " + task reads naturally.
function youDo(task) {
  const t = task.trim().replace(/\.$/, "");
  const first = /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
  return `You ${first}.`;
}

// Healthcare roles that are not patient-facing keep office hours.
const OFFICE_CODES = ["29-2072", "29-9021", "29-9092", "29-9099", "31-9094", "29-1031"];

export function templateDay(occ) {
  const s = OFFICE_CODES.some(c => occ.code.startsWith(c)) ? OFFICE : (SCHEDULES[occ.code.slice(0, 2)] || OFFICE);
  const middle = occ.tasks.slice(0, 3);
  const scenes = [
    [s.open[0], s.open[1]],
    ...middle.map(([label, task]) => [label, youDo(task)]),
    [s.close[0], s.close[1]],
  ];
  while (scenes.length < 5) scenes.splice(scenes.length - 1, 0, ["Focused work", "You work through the core tasks of the role."]);
  return scenes.map(([title, text], i) => ({ time: clock(s.start + OFFSETS[i]), title, text }));
}

export function templateCerts(occ) {
  return candidatesFor(occ.code, 3).map(c => ({ id: c.id, why: c.note }));
}

export function generateWithTemplates(occ) {
  return { day: templateDay(occ), certs: templateCerts(occ), generator: "template" };
}
