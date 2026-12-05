/**
 * Renvoie vers Strapi PROD les images dont le fichier a disparu (conteneur
 * redéployé sans volume), à partir des images de ce projet local.
 *
 * Pour chaque fichier de la médiathèque PROD :
 *   - si son URL répond 200 : rien à faire ;
 *   - sinon : on retrouve l'image d'origine en local (même nom de fichier,
 *     départagé par les dimensions) et on la renvoie avec l'API « replace »
 *     de Strapi (POST /api/upload?id=…). Le fichier garde son id : les liens
 *     avec les produits et variantes ne bougent pas, les miniatures sont
 *     régénérées.
 *
 * Prérequis côté PROD : Settings > API Tokens > Create new API Token,
 * type « Full access » (ou Custom avec Upload : find + upload).
 *
 * Usage :
 *   PROD_URL=https://api.mon-domaine.com PROD_TOKEN=xxx node scripts/upload-images-prod.js           # simulation
 *   PROD_URL=https://api.mon-domaine.com PROD_TOKEN=xxx node scripts/upload-images-prod.js --apply   # envoi réel
 * Options :
 *   --all     envoie aussi les images de la médiathèque locale qui n'existent
 *             pas encore en PROD (ajoutées comme nouveaux fichiers, non liées
 *             à un produit). Rejouable : une image déjà présente n'est pas
 *             renvoyée en double.
 *   --force   renvoie aussi les images qui répondent déjà 200
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const ROOT = path.join(__dirname, '..');
const APPLY = process.argv.includes('--apply');
const FORCE = process.argv.includes('--force');
const ALL = process.argv.includes('--all');
const PROD_URL = (process.env.PROD_URL || '').replace(/\/+$/, '');
const PROD_TOKEN = process.env.PROD_TOKEN || '';
const LOCAL_DB = process.env.LOCAL_DB || path.join(ROOT, '.tmp', 'data.db');

if (!PROD_URL || !PROD_TOKEN) {
  console.error('PROD_URL et PROD_TOKEN sont obligatoires (voir en-tête du script).');
  process.exit(1);
}

const norm = (s) => String(s || '').normalize('NFC').toLowerCase();

/** Index des images locales disponibles : nom d'origine -> [{ path, width, height, mime }] */
function buildLocalIndex() {
  const index = new Map();
  const localFiles = []; // médiathèque locale complète, pour --all
  const add = (name, entry) => {
    if (!fs.existsSync(entry.path)) return;
    const key = norm(name);
    const list = index.get(key) || [];
    if (!list.some((e) => e.path === entry.path)) list.push(entry);
    index.set(key, list);
  };

  // 1) Médiathèque de la base locale (public/uploads)
  if (fs.existsSync(LOCAL_DB)) {
    const db = new Database(LOCAL_DB, { readonly: true, fileMustExist: true });
    const rows = db
      .prepare(
        "select name, url, width, height, mime, alternative_text as alternativeText, caption from files where provider = 'local' order by id"
      )
      .all();
    for (const r of rows) {
      const entry = { path: path.join(ROOT, 'public', r.url), width: r.width, height: r.height, mime: r.mime };
      add(r.name, entry);
      if (fs.existsSync(entry.path)) localFiles.push({ ...r, ...entry });
    }
    db.close();
  }

  // 2) Images du seed (seed/uploads), utiles si la base locale a changé
  const seedData = path.join(ROOT, 'seed', 'data.json');
  if (fs.existsSync(seedData)) {
    const { files = [] } = JSON.parse(fs.readFileSync(seedData, 'utf8'));
    for (const f of files) {
      add(f.name, { path: path.join(ROOT, 'seed', 'uploads', f.file), width: null, height: null, mime: f.mime });
    }
  }
  return { index, localFiles };
}

function pickLocal(index, prodFile) {
  const candidates = index.get(norm(prodFile.name)) || [];
  if (candidates.length <= 1) return candidates[0] || null;
  // plusieurs images avec le même nom : on garde celle qui a les mêmes dimensions
  return (
    candidates.find((c) => c.width === prodFile.width && c.height === prodFile.height) || candidates[0]
  );
}

const absolute = (url) => (/^https?:\/\//.test(url) ? url : `${PROD_URL}${url}`);

async function isReachable(url) {
  try {
    const res = await fetch(absolute(url), { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

async function api(pathname, init = {}) {
  const res = await fetch(`${PROD_URL}${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${PROD_TOKEN}`, ...(init.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${pathname} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function replaceFile(prodFile, local) {
  const form = new FormData();
  const buffer = fs.readFileSync(local.path);
  form.append('files', new Blob([buffer], { type: local.mime || prodFile.mime }), prodFile.name);
  form.append(
    'fileInfo',
    JSON.stringify({
      name: prodFile.name,
      alternativeText: prodFile.alternativeText ?? null,
      caption: prodFile.caption ?? null,
    })
  );
  return api(`/api/upload?id=${prodFile.id}`, { method: 'POST', body: form });
}

/** Ajoute une image locale comme nouveau fichier de la médiathèque PROD */
async function uploadNew(localFile) {
  const form = new FormData();
  form.append('files', new Blob([fs.readFileSync(localFile.path)], { type: localFile.mime }), localFile.name);
  form.append(
    'fileInfo',
    JSON.stringify({
      name: localFile.name,
      alternativeText: localFile.alternativeText ?? null,
      caption: localFile.caption ?? null,
    })
  );
  return api('/api/upload', { method: 'POST', body: form });
}

/** Images locales sans équivalent en PROD (même nom, départagé par les dimensions) */
function findMissingInProd(localFiles, prodFiles) {
  const claimed = new Set();
  const missing = [];
  // d'abord les correspondances exactes (nom + dimensions), puis par nom seul
  const sameName = (l) => prodFiles.filter((p) => !claimed.has(p.id) && norm(p.name) === norm(l.name));
  const pending = [];
  for (const l of localFiles) {
    const exact = sameName(l).find((p) => p.width === l.width && p.height === l.height);
    if (exact) claimed.add(exact.id);
    else pending.push(l);
  }
  for (const l of pending) {
    const byName = sameName(l)[0];
    if (byName) claimed.add(byName.id);
    else missing.push(l);
  }
  return missing;
}

async function main() {
  console.log(`Strapi PROD : ${PROD_URL}`);
  console.log(APPLY ? 'Mode : ENVOI RÉEL (--apply)\n' : 'Mode : SIMULATION (ajoute --apply pour envoyer)\n');

  const prodFiles = await api('/api/upload/files');
  const { index: local, localFiles } = buildLocalIndex();
  console.log(`Fichiers dans la médiathèque PROD : ${prodFiles.length}`);
  console.log(`Images dans la médiathèque locale : ${localFiles.length}\n`);

  const report = { ok: [], replaced: [], toReplace: [], missingLocally: [], added: [], toAdd: [], errors: [] };

  for (const file of prodFiles) {
    const reachable = await isReachable(file.url);
    if (reachable && !FORCE) {
      report.ok.push(file.name);
      continue;
    }
    const source = pickLocal(local, file);
    if (!source) {
      report.missingLocally.push(`${file.name} (id ${file.id})`);
      console.log(`  ✗ introuvable en local : ${file.name}`);
      continue;
    }
    if (!APPLY) {
      report.toReplace.push(file.name);
      console.log(`  → à renvoyer : ${file.name}  <=  ${path.relative(ROOT, source.path)}`);
      continue;
    }
    try {
      await replaceFile(file, source);
      report.replaced.push(file.id);
      console.log(`  ✓ renvoyée : ${file.name}`);
    } catch (err) {
      report.errors.push(`${file.name} : ${err.message}`);
      console.log(`  ✗ erreur : ${file.name} : ${err.message}`);
    }
  }

  if (ALL) {
    const missing = findMissingInProd(localFiles, prodFiles);
    if (missing.length) console.log(`\nImages locales absentes de PROD : ${missing.length}`);
    for (const l of missing) {
      if (!APPLY) {
        report.toAdd.push(l.name);
        console.log(`  + à ajouter : ${l.name}  <=  ${path.relative(ROOT, l.path)}`);
        continue;
      }
      try {
        const [created] = await uploadNew(l);
        report.added.push(created.id);
        report.replaced.push(created.id); // vérifié avec les autres ci-dessous
        console.log(`  ✓ ajoutée : ${l.name}`);
      } catch (err) {
        report.errors.push(`${l.name} : ${err.message}`);
        console.log(`  ✗ erreur : ${l.name} : ${err.message}`);
      }
    }
  }

  console.log('\nRésumé');
  console.log(`  déjà en ligne         : ${report.ok.length}`);
  if (APPLY) console.log(`  renvoyées             : ${report.replaced.length - report.added.length}`);
  else console.log(`  à renvoyer            : ${report.toReplace.length}`);
  if (ALL && APPLY) console.log(`  ajoutées (nouvelles)  : ${report.added.length}`);
  else if (ALL) console.log(`  à ajouter (nouvelles) : ${report.toAdd.length}`);
  console.log(`  introuvables en local : ${report.missingLocally.length}`);
  if (APPLY) console.log(`  erreurs               : ${report.errors.length}`);
  for (const e of report.errors) console.log(`    - ${e}`);

  if (APPLY && report.replaced.length) {
    // vérification : chaque image renvoyée doit maintenant répondre 200
    const after = await api('/api/upload/files');
    const ids = new Set(report.replaced);
    let broken = 0;
    for (const f of after.filter((f) => ids.has(f.id))) {
      if (!(await isReachable(f.url))) broken++;
    }
    console.log(`\nVérification après envoi : ${ids.size - broken} OK, ${broken} toujours inaccessible(s).`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
