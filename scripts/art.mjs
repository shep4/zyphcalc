// Build the web copies of the image library.  Usage: npm run art
// Reads art-src/manifest.csv, leaves the originals alone, writes public/art/lib/*.webp and lib/data/art.json.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SRC = "art-src";
const OUT = "public/art/lib";
const INDEX = "lib/data/art.json";

/** Minimal CSV reader: quoted fields, doubled quotes, commas inside quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  const head = rows.shift().map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

const pct = (v, d) => { const n = Number(v); return v !== "" && Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d; };
const newer = async (a, b) => { try { return (await fs.stat(a)).mtimeMs >= (await fs.stat(b)).mtimeMs; } catch { return false; } };

const rows = parseCsv(await fs.readFile(path.join(SRC, "manifest.csv"), "utf8"));
await fs.mkdir(OUT, { recursive: true });
const seen = new Set();
const index = [];
const problems = [];
let made = 0;

for (const r of rows) {
  const where = `manifest row ${r.id || "(no id)"}`;
  if (!/^[A-Za-z0-9_-]+$/.test(r.id || "")) { problems.push(`${where}: id must be letters, digits, _ or -`); continue; }
  if (seen.has(r.id)) { problems.push(`${where}: duplicate id`); continue; }
  seen.add(r.id);
  if (r.section !== "today" && r.section !== "foods") { problems.push(`${where}: section must be today or foods`); continue; }
  const folder = r.section === "today" ? "01_TODAY" : "02_FOODS";
  if (!r.filename.startsWith(folder + "/")) { problems.push(`${where}: a ${r.section} image must be in ${folder}/`); continue; }
  const src = path.join(SRC, r.filename);
  let meta;
  try { meta = await sharp(src).metadata(); } catch { problems.push(`${where}: can't read ${r.filename}`); continue; }
  const fx = pct(r.focus_x, 50), fy = pct(r.focus_y, 50);
  const tags = r.tags.split(";").map((t) => t.trim().toLowerCase()).filter(Boolean);
  const entry = { id: r.id, section: r.section, alt: r.alt, tags, w: meta.width, h: meta.height, focus: [fx, fy], ...(r.rotation_group ? { group: r.rotation_group } : {}) };

  if (r.section === "foods") {
    // square thumbnail around the focus point (rows show it at about 56 px; 192 px covers 3x screens) + a medium copy
    const side = Math.min(meta.width, meta.height);
    const left = Math.round(Math.max(0, Math.min(meta.width - side, (meta.width * fx) / 100 - side / 2)));
    const top = Math.round(Math.max(0, Math.min(meta.height - side, (meta.height * fy) / 100 - side / 2)));
    const t = path.join(OUT, `${r.id}-t.webp`), m = path.join(OUT, `${r.id}-m.webp`);
    if (!(await newer(t, src))) { await sharp(src).extract({ left, top, width: side, height: side }).resize(192, 192).webp({ quality: 82 }).toFile(t); made++; }
    if (!(await newer(m, src))) { await sharp(src).resize({ width: Math.min(960, meta.width), withoutEnlargement: true }).webp({ quality: 80 }).toFile(m); made++; }
    entry.thumb = `/art/lib/${r.id}-t.webp`;
    entry.image = `/art/lib/${r.id}-m.webp`;
  } else {
    const f = path.join(OUT, `${r.id}.webp`);
    if (!(await newer(f, src))) { await sharp(src).resize({ width: Math.min(1290, meta.width), withoutEnlargement: true }).webp({ quality: 80 }).toFile(f); made++; }
    entry.image = `/art/lib/${r.id}.webp`;
  }
  index.push(entry);
}

// files on disk that the manifest doesn't mention are reported, never silently used
for (const folder of ["01_TODAY", "02_FOODS"]) {
  for (const f of await fs.readdir(path.join(SRC, folder)).catch(() => [])) {
    if (/\.(png|jpe?g|webp)$/i.test(f) && !rows.some((r) => r.filename === `${folder}/${f}`)) problems.push(`${folder}/${f} is not in manifest.csv — add a row for it`);
  }
}
// web copies whose source was removed
const keep = new Set(index.flatMap((e) => [e.thumb, e.image].filter(Boolean).map((u) => path.basename(u))));
for (const f of await fs.readdir(OUT)) if (!keep.has(f)) { await fs.unlink(path.join(OUT, f)); console.log("removed stale", f); }

index.sort((a, b) => a.id.localeCompare(b.id));
await fs.writeFile(INDEX, JSON.stringify(index, null, 1) + "\n");
const n = (s) => index.filter((e) => e.section === s).length;
console.log(`library: ${n("today")} today, ${n("foods")} foods · ${made} web cop${made === 1 ? "y" : "ies"} written`);
if (problems.length) { console.error("\nNeeds attention:\n- " + problems.join("\n- ")); process.exitCode = 1; }
