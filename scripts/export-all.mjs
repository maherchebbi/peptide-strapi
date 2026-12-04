// Usage : STRAPI_URL=... STRAPI_TOKEN=... node scripts/export-all.mjs
// Exporte TOUS les produits dans scripts/export/<slug>.json (même populate que export-product.mjs)
import fs from "fs";
import { execFileSync } from "child_process";

const BASE = process.env.STRAPI_URL?.replace(/\/$/, "");
const TOKEN = process.env.STRAPI_TOKEN;
if (!BASE || !TOKEN) {
  console.error("STRAPI_URL et STRAPI_TOKEN requis");
  process.exit(1);
}
const res = await fetch(
  `${BASE}/api/products?fields[0]=slug&fields[1]=name&pagination[pageSize]=200&sort=id:asc`,
  { headers: { Authorization: `Bearer ${TOKEN}` } }
);
if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
const { data } = await res.json();

fs.mkdirSync("scripts/export", { recursive: true });
for (const p of data) {
  execFileSync("node", ["scripts/export-product.mjs", p.slug], { stdio: "inherit" });
  fs.renameSync(`product-${p.slug}.json`, `scripts/export/${p.slug}.json`);
}
console.log(`\n✅ ${data.length} fiches dans scripts/export/`);
console.log(data.map((p) => `- ${p.slug}`).join("\n"));