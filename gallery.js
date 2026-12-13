// Galleriet: bilder och korta klipp i en mapp. Ordning och bildtexter står i galleri.json i samma mapp.
// En fil som läggs i mappen utan att stå i listan kommer med ändå, sist. En rad vars fil saknas hoppas över.
import fs from 'node:fs';
import path from 'node:path';

export const IMAGES = ['.jpg', '.jpeg', '.png', '.webp'];
export const FILMS = ['.mp4', '.webm'];
export const MAX_IMAGE = 8 * 1024 * 1024;     // 8 MB
export const MAX_FILM = 60 * 1024 * 1024;     // 60 MB
const LIST = 'galleri.json';
const kind = (file) => (FILMS.includes(path.extname(file).toLowerCase()) ? 'film' : IMAGES.includes(path.extname(file).toLowerCase()) ? 'bild' : null);

// "03-skin-fade.webp" blir "Skin fade": en rimlig bildtext när ingen är skriven.
export const textFromName = (file) => {
  const s = path.basename(file, path.extname(file)).replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

export function listGallery(dir) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => kind(f)); } catch { return []; }
  let listed = [];
  try { const j = JSON.parse(fs.readFileSync(path.join(dir, LIST), 'utf8')); if (Array.isArray(j)) listed = j; } catch { /* ingen lista än */ }
  const out = [], seen = new Set();
  for (const row of listed) {
    const fil = String(row?.fil || '');
    if (!files.includes(fil) || seen.has(fil)) continue;
    seen.add(fil); out.push({ fil, text: String(row.text || '').slice(0, 160) || textFromName(fil), typ: kind(fil) });
  }
  for (const fil of files.sort()) if (!seen.has(fil)) out.push({ fil, text: textFromName(fil), typ: kind(fil) });
  return out;
}

export function saveGallery(dir, rows) {
  const have = new Set(listGallery(dir).map((g) => g.fil));
  const clean = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const fil = String(r?.fil || '');
    if (have.has(fil) && !clean.some((c) => c.fil === fil)) clean.push({ fil, text: String(r.text || '').trim().slice(0, 160) });
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, LIST), JSON.stringify(clean, null, 2) + '\n');
}

// Filens början måste stämma med ändelsen, så att inget annat än bilder och film kan laddas upp.
function looksLike(ext, b) {
  const at = (s, o = 0) => b.subarray(o, o + s.length).toString('latin1') === s;
  if (ext === '.jpg' || ext === '.jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === '.png') return at('\x89PNG');
  if (ext === '.webp') return at('RIFF') && at('WEBP', 8);
  if (ext === '.mp4') return at('ftyp', 4);
  if (ext === '.webm') return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  return false;
}

/** Sparar en uppladdad fil. Kastar Error med .code = 'INVALID' och ett meddelande till den som laddar upp. */
export function addToGallery(dir, name, data) {
  const fail = (msg) => Object.assign(new Error(msg), { code: 'INVALID' });
  const ext = path.extname(String(name)).toLowerCase();
  const typ = kind('x' + ext);
  if (!typ) throw fail('Filen måste vara en bild (jpg, png, webp) eller ett klipp (mp4, webm).');
  if (data.length > (typ === 'film' ? MAX_FILM : MAX_IMAGE)) throw fail(typ === 'film' ? 'Klippet är för stort. Högst 60 MB.' : 'Bilden är för stor. Högst 8 MB.');
  if (data.length < 16 || !looksLike(ext, data)) throw fail('Filen ser inte ut att vara det som ändelsen säger.');
  const base = path.basename(String(name), path.extname(String(name))).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || typ;
  fs.mkdirSync(dir, { recursive: true });
  let file = `${base}${ext}`;
  for (let i = 2; fs.existsSync(path.join(dir, file)); i++) file = `${base}-${i}${ext}`;
  fs.writeFileSync(path.join(dir, file), data);
  const rows = listGallery(dir).filter((g) => g.fil !== file).map(({ fil, text }) => ({ fil, text }));
  saveGallery(dir, [{ fil: file, text: '' }, ...rows]);         // nytt hamnar först
  return file;
}

export function removeFromGallery(dir, file) {
  const fil = path.basename(String(file));
  if (!listGallery(dir).some((g) => g.fil === fil)) return false;
  fs.rmSync(path.join(dir, fil), { force: true });
  saveGallery(dir, listGallery(dir));
  return true;
}
