// Usage : node scripts/apply-all.mjs            (aperçu pour chaque peptide)
//         STRAPI_URL=... STRAPI_TOKEN=... node scripts/apply-all.mjs --push
// Pour chaque scripts/nouveau/<slug>.json, fusionne avec scripts/export/<slug>.json
import fs from "fs";
import { spawnSync } from "child_process";

const push = process.argv.includes("--push");
const files = fs.existsSync("scripts/nouveau")
  ? fs.readdirSync("scripts/nouveau").filter((f) => f.endsWith(".json"))
  : [];
if (!files.length) {
  console.error("Aucun fichier dans scripts/nouveau/");
  process.exit(1);
}
let ok = 0, ko = [];
for (const f of files) {
  const slug = f.replace(/\.json$/, "");
  const oldPath = `scripts/export/${slug}.json`;
  if (!fs.existsSync(oldPath)) { ko.push(`${slug} (export manquant)`); continue; }
  console.log(`\n=== ${slug} ===`);
  const args = ["scripts/apply-content.mjs", oldPath, `scripts/nouveau/${f}`];
  if (push) args.push("--push");
  const r = spawnSync("node", args, { stdio: "inherit" });
  r.status === 0 ? ok++ : ko.push(slug);
}
console.log(`\nTerminé : ${ok} OK, ${ko.length} en échec${ko.length ? " → " + ko.join(", ") : ""}`);