// Usage :
//   node apply-content.mjs <ancien-export.json> <nouveau-contenu.json>            -> aperçu (dry-run), écrit product-<slug>.updated.json
//   node apply-content.mjs <ancien-export.json> <nouveau-contenu.json> --push     -> envoie les textes à Strapi
//
// Pour --push : STRAPI_URL et STRAPI_TOKEN doivent être définis (même token que pour l'export).
// Seuls les TEXTES sont envoyés. Images, variantes, prix, catégorie, sourceInfo et dosage ne sont pas touchés.

import fs from "fs";

const [oldPath, newPath, flag] = process.argv.slice(2);
if (!oldPath || !newPath) {
  console.error("Usage : node apply-content.mjs <ancien-export.json> <nouveau-contenu.json> [--push]");
  process.exit(1);
}

const old = JSON.parse(fs.readFileSync(oldPath, "utf8"));
const next = JSON.parse(fs.readFileSync(newPath, "utf8"));

if (old.slug !== next.slug) {
  console.error(`❌ Slugs différents : ${old.slug} ≠ ${next.slug}`);
  process.exit(1);
}

// Champs texte simples (niveau racine)
const SCALARS = ["subtitle", "short", "description", "intro", "purityNote"];
// Composants répétables (listes)
const LISTS = [
  "facts", "chemistry", "highlights", "mechanism", "history", "handling",
  "storage", "safety", "references", "timeline", "synergies", "stacks",
  "sideEffects", "extraSections",
];

// Retire les "id" internes Strapi pour que les composants soient recréés proprement
const stripIds = (v) =>
  Array.isArray(v)
    ? v.map(stripIds)
    : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "id").map(([k, x]) => [k, stripIds(x)]))
    : v;

// Accepte soit {slug, fr, en}, soit un produit Strapi complet (déjà fusionné)
const fr = next.fr ?? next;
const en = next.en ?? next.translations?.en ?? {};
const data = {};

for (const k of SCALARS) if (fr[k] != null) data[k] = fr[k];
for (const k of LISTS) if (Array.isArray(fr[k])) data[k] = stripIds(fr[k]);

// Traductions : on garde tout ce qui existe déjà (dosage, etc.) et on écrase uniquement les champs fournis
const oldEn = old.translations?.en ?? {};
const newEn = { ...oldEn };
for (const k of [...SCALARS, ...LISTS]) if (en[k] != null) newEn[k] = en[k];
data.translations = { ...(old.translations ?? {}), en: newEn };

// Fichier d'aperçu : ancien produit complet + textes remplacés (structure/images inchangées)
const preview = { ...old, ...data };
const out = `product-${old.slug}.updated.json`;
fs.writeFileSync(out, JSON.stringify(preview, null, 2));
console.log(`✅ Aperçu écrit dans ${out}`);

// Résumé des changements
for (const k of [...SCALARS, ...LISTS]) {
  if (data[k] === undefined) continue;
  const before = Array.isArray(old[k]) ? `${old[k].length} éléments` : old[k] == null ? "vide" : "texte";
  const after = Array.isArray(data[k]) ? `${data[k].length} éléments` : "texte";
  console.log(`  ${k.padEnd(14)} ${before} → ${after}`);
}
console.log("  Non touchés : image, variants, price, category, sourceInfo, dosage (+ translations.en.dosage)");

if (flag === "--push") {
  const BASE = process.env.STRAPI_URL?.replace(/\/$/, "");
  const TOKEN = process.env.STRAPI_TOKEN;
  if (!BASE || !TOKEN) {
    console.error("❌ STRAPI_URL / STRAPI_TOKEN manquants");
    process.exit(1);
  }
  const res = await fetch(`${BASE}/api/products/${old.documentId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) {
    console.error(`❌ ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  console.log("✅ Textes envoyés à Strapi (si Draft & Publish est actif, publiez l'entrée si besoin).");
} else {
  console.log("ℹ️  Dry-run : rien n'a été envoyé. Ajoutez --push pour appliquer.");
}