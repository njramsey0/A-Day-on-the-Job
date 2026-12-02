// Text helpers: HTML to plain text, job-title normalization and tokenizing.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function htmlToText(html = "") {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
      if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function excerpt(text, max = 220) {
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(" ", max - 1)).replace(/[,.;:\s]+$/, "") + "…";
}

// Common German job-title words (Arbeitnow lists mostly German jobs) mapped to English so they can be matched.
const GERMAN = [
  [/softwareentwickler|software-entwickler/g, "software developer"], [/entwickler(in)?/g, "developer"],
  [/krankenpfleger(in)?|gesundheits- und krankenpfleger(in)?|pflegefachkraft|pflegefachfrau|pflegefachmann/g, "registered nurse"],
  [/altenpfleger(in)?/g, "nursing assistant"], [/pflegehelfer(in)?/g, "nursing assistant"],
  [/elektroniker(in)?|elektriker(in)?/g, "electrician"], [/mechatroniker(in)?/g, "mechatronics technician"],
  [/kfz-mechaniker(in)?|kfz-mechatroniker(in)?/g, "automotive mechanic"], [/mechaniker(in)?/g, "mechanic"],
  [/koch|köchin/g, "cook"], [/buchhalter(in)?|finanzbuchhalter(in)?/g, "bookkeeper"], [/steuerfachangestellte(r)?/g, "tax preparer"],
  [/vertriebsmitarbeiter(in)?|vertrieb/g, "sales representative"], [/kaufmann|kauffrau|kaufleute/g, "clerk"],
  [/kaufmännische?r?|kaufmännisch/g, "office"], [/berater(in)?/g, "consultant"], [/ingenieur(in)?/g, "engineer"], [/projektleiter(in)?|projektmanager(in)?/g, "project manager"],
  [/sachbearbeiter(in)?/g, "administrative clerk"], [/assistenz/g, "assistant"], [/lehrer(in)?/g, "teacher"],
  [/erzieher(in)?/g, "childcare worker"], [/fahrer(in)?|berufskraftfahrer(in)?|lkw-fahrer(in)?/g, "truck driver"],
  [/lagerist(in)?|lagermitarbeiter(in)?|fachkraft für lagerlogistik/g, "warehouse worker"], [/verkäufer(in)?/g, "retail salesperson"],
  [/leiter(in)?/g, "manager"], [/werkstudent(in)?/g, ""], [/praktikum|praktikant(in)?|ausbildung|azubi/g, ""],
  [/mitarbeiter(in)?/g, ""], [/gesucht|teilzeit|vollzeit|minijob/g, ""],
  // Portuguese and Spanish (common on remote boards)
  [/desenvolvedor(a)?|desarrollador(a)?|programador(a)?/g, "developer"], [/engenheiro(a)?|ingeniero(a)?/g, "engineer"],
  [/\bdados\b|\bdatos\b/g, "data"], [/analista/g, "analyst"], [/enfermeir[oa]|enfermer[oa]/g, "registered nurse"], [/vendedor(a)?|ventas|vendas/g, "sales"],
  [/gerente/g, "manager"], [/coordenador(a)?|coordinador(a)?/g, "coordinator"], [/assistente|asistente/g, "assistant"],
  [/professor(a)?|profesor(a)?/g, "teacher"], [/contador(a)?/g, "accountant"], [/dise[ñn]ador(a)?/g, "designer"],
  [/motorista|conductor(a)?/g, "driver"], [/cientista de dados|cient[ií]fico de datos/g, "data scientist"],
  [/suporte|soporte/g, "support"], [/atendimento|atenci[óo]n al cliente/g, "customer service"],
  [/\b(de|da|do|dos|das|del|para|e|y|em|en|remoto|sistemas|s[êe]nior|pleno|j[úu]nior)\b/g, " "],
];

// Words that describe level or arrangement rather than the occupation itself.
const NOISE = new Set(("senior sr sr. junior jr jr. lead principal staff mid midlevel mid-level level entry entry-level experienced " +
  "i ii iii iv v 1 2 3 remote hybrid onsite on-site contract contractor temporary temp part-time full-time fulltime parttime " +
  "freelance freelancer intern internship new grad graduate trainee apprentice m w d f x all genders gn h/f m/f/d m/w/d " +
  "tier worldwide usa us uk eu emea apac latam global anywhere job jobs opportunity urgent hiring").split(" "));

export function normalizeTitle(raw = "") {
  let s = " " + String(raw).toLowerCase() + " ";
  s = s.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ");      // (m/w/d), [Remote], etc.
  s = s.split(/\s[-–—|:•]\s|\s@\s|,\s| \/ /)[0];              // "Nurse - Night Shift" -> "Nurse"
  for (const [re, en] of GERMAN) s = s.replace(re, " " + en + " ");
  s = s.replace(/\b(back[- ]?end|front[- ]?end|full[- ]?stack|software|platform|mobile|ios|android)\s+(engineer|developer)\b/g, " software developer ");
  s = s.replace(/[^a-z0-9+#.&/ -]/g, " ").replace(/\//g, " ");
  const words = s.split(/\s+/).filter(w => w && !NOISE.has(w));
  return words.join(" ").replace(/\s+/g, " ").trim();
}

export function stem(w) {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

const STOP = new Set("and or of the a an in for to with at on by & -".split(" "));
export function tokens(s) {
  return String(s).toLowerCase().split(/[^a-z0-9+#]+/).filter(w => w && !STOP.has(w)).map(stem);
}
