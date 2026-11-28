// Checks Scripts/parameter-help.json against the Take 5 User's Guide text.
// Usage: bun fetch-manual.ts (once), then bun check-help.ts [parameter-help.json] [guide-flow.txt] [help-params.json]
import { resolve } from "node:path";

type Entry = { id: string; name: string; help: string; quote: string | null; page: number | null };

const dir = import.meta.dir;
const [helpPath, guidePath, paramsPath] = [
  process.argv[2] ?? resolve(dir, "../../../Scripts/parameter-help.json"),
  process.argv[3] ?? resolve(dir, ".manual/guide-flow.txt"),
  process.argv[4] ?? resolve(dir, "help-params.json"),
];

const MAX_HELP = 220;
// Printed page number = 1-based PDF page index - 9.
const PAGE_OFFSET = 9;

const normalise = (s: string) =>
  s
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const entries: Entry[] = await Bun.file(helpPath).json();
const guideRaw = await Bun.file(guidePath).text();
const params: { id: string }[] = await Bun.file(paramsPath).json();

const guide = normalise(guideRaw);
const pages = guideRaw.split("\f").map(normalise);

const failures: string[] = [];
const fail = (id: string, why: string) => failures.push(`${id}: ${why}`);

const ids = new Set(entries.map((e) => e.id));
for (const p of params) if (!ids.has(p.id)) fail(p.id, "missing from parameter-help.json");
const seen = new Set<string>();
for (const e of entries) {
  if (seen.has(e.id)) fail(e.id, "duplicate id");
  seen.add(e.id);
}

let verified = 0;
const nullQuotes: string[] = [];
for (const e of entries) {
  if (!e.help?.trim()) fail(e.id, "empty help");
  else if (e.help.length > MAX_HELP) fail(e.id, `help is ${e.help.length} characters (max ${MAX_HELP})`);

  if (e.quote === null) {
    nullQuotes.push(e.id);
    if (e.page !== null) fail(e.id, "page set but quote is null");
    continue;
  }
  const q = normalise(e.quote);
  if (!guide.includes(q)) {
    fail(e.id, `quote not found in manual: "${e.quote}"`);
    continue;
  }
  if (typeof e.page !== "number") {
    fail(e.id, "quote has no page");
    continue;
  }
  const pageText = pages[e.page + PAGE_OFFSET - 1];
  if (!pageText?.includes(q)) {
    const found = pages.flatMap((t, i) => (t.includes(q) ? [i + 1 - PAGE_OFFSET] : []));
    fail(e.id, `quote not on p. ${e.page}; found on p. ${found.join(", ") || "none (spans pages?)"}`);
    continue;
  }
  verified++;
}

console.log(`${entries.length} entries, ${params.length} parameters`);
console.log(`${verified} quotes verified against the manual and page`);
console.log(`${nullQuotes.length} null quotes: ${nullQuotes.join(", ") || "none"}`);

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("PASS");
