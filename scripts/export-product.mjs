import fs from "fs";

const BASE = process.env.STRAPI_URL?.replace(/\/$/, "");
const TOKEN = process.env.STRAPI_TOKEN;
const slug = process.argv[2];

if (!BASE || !TOKEN || !slug) {
  console.error(
    "Usage : node scripts/export-product.mjs <slug>  (avec STRAPI_URL et STRAPI_TOKEN définis)"
  );
  process.exit(1);
}

const headers = { Authorization: `Bearer ${TOKEN}` };

// Même liste de populate que dans app/lib/shop.ts
const POPULATE = [
  "populate[category][populate][parent]=true",
  "populate[image]=true",
  "populate[variants][populate][image]=true",
  "populate[facts]=true",
  "populate[chemistry]=true",
  "populate[highlights]=true",
  "populate[mechanism]=true",
  "populate[history]=true",
  "populate[handling]=true",
  "populate[storage]=true",
  "populate[safety]=true",
  "populate[references]=true",
  "populate[timeline]=true",
  "populate[synergies]=true",
  "populate[stacks]=true",
  "populate[sideEffects]=true",
  "populate[extraSections]=true",
  "populate[sourceInfo]=true",
  "populate[dosage][populate][referenceDosages]=true",
  "populate[dosage][populate][titrationPhases]=true",
  "populate[dosage][populate][reconstitution]=true",
  "populate[dosage][populate][notes]=true",
  "populate[dosage][populate][relatedSections]=true",
  "populate[dosage][populate][extraStats]=true",
].join("&");

async function get(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`${res.status} ${await res.text()}`);
  }
  return res.json();
}

const found = await get(
  `${BASE}/api/products?filters[slug][$eq]=${encodeURIComponent(slug)}&${POPULATE}`
);
const product = found.data?.[0];

if (!product) {
  console.log(`❌ Aucun produit avec le slug "${slug}". Slugs existants :`);
  const all = await get(
    `${BASE}/api/products?fields[0]=slug&fields[1]=name&pagination[pageSize]=200&sort=id:asc`
  );
  for (const p of all.data) console.log(`- ${p.slug}  (${p.name})`);
  process.exit(1);
}

const file = `product-${slug}.json`;
fs.writeFileSync(file, JSON.stringify(product, null, 2));
console.log(`✅ Fiche exportée dans ${file}`);