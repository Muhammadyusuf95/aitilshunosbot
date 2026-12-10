// Online dars va Milliy sertifikat materiallari bazalari (JSON fayllar). Hammasi Worker bilan birga yuklanadi —
// tashqi xizmatlarsiz, tashqi xizmat uzilsa ham ishlaydi. Format README.md da tushuntirilgan.
import DARSLAR from "./data/darslar.json";
import SERT from "./data/sertifikat.json";

const str = (v) => (typeof v === "string" ? v.trim() : "");

function slug(s, fallback) {
  const t = String(s || "")
    .toLowerCase()
    .replace(/[ʻʼ‘’`´']/g, "")
    .replace(/[^a-z0-9а-яёўқғҳ]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return t || fallback;
}

function unwrap(input) {
  return input && typeof input === "object" && "default" in input && !Array.isArray(input) ? input.default : input;
}

function uniqueId(base, used) {
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

/** Darslar: [{ id, nom, emoji, darslar: [{ id, key, nom, matn, test_bolim, havola, fayl }] }] */
export function parseLessons(input) {
  const data = unwrap(input);
  const raw = Array.isArray(data) ? data : Array.isArray(data?.bolimlar) ? data.bolimlar : [];
  const usedSec = new Set();
  const out = [];
  raw.forEach((b, bi) => {
    const nom = str(b?.nom);
    if (!nom) return;
    const id = uniqueId(slug(b.id || nom, `b${bi + 1}`), usedSec);
    const usedLes = new Set();
    const darslar = [];
    (Array.isArray(b.darslar) ? b.darslar : []).forEach((d, di) => {
      const dn = str(d?.nom);
      const matn = str(d?.matn);
      const havola = /^https?:\/\//i.test(str(d?.havola)) ? str(d.havola) : "";
      const fayl = str(d?.fayl);
      if (!dn || (!matn && !havola && !fayl)) return;
      const lid = uniqueId(slug(d.id || dn, `d${di + 1}`), usedLes);
      darslar.push({ id: lid, key: `${id}/${lid}`, nom: dn, matn, test_bolim: str(d.test_bolim), havola, fayl });
    });
    out.push({ id, nom, emoji: str(b.emoji) || "📘", darslar });
  });
  return out;
}

/** Materiallar: [{ id, nom, bolim, matn, havola, fayl, test_bolim }] — bo'limlar bo'yicha guruhlanadi. */
export function parseMaterials(input) {
  const data = unwrap(input);
  const raw = Array.isArray(data) ? data : Array.isArray(data?.materiallar) ? data.materiallar : [];
  const used = new Set();
  const items = [];
  raw.forEach((m, i) => {
    const nom = str(m?.nom);
    const matn = str(m?.matn);
    const havola = /^https?:\/\//i.test(str(m?.havola)) ? str(m.havola) : "";
    const fayl = str(m?.fayl);
    if (!nom || (!matn && !havola && !fayl)) return;
    items.push({ id: uniqueId(slug(m.id || nom, `m${i + 1}`), used), nom, bolim: str(m.bolim) || "Umumiy", matn, havola, fayl, test_bolim: str(m.test_bolim), test_baza: str(m.test_baza).toLowerCase() });
  });
  const groups = [];
  for (const it of items) {
    let g = groups.find(x => x.nom === it.bolim);
    if (!g) groups.push((g = { nom: it.bolim, items: [] }));
    g.items.push(it);
  }
  return groups;
}

export const LESSONS = parseLessons(DARSLAR);
export const MATERIALS = parseMaterials(SERT);

export function lessonCount() {
  return LESSONS.reduce((n, b) => n + b.darslar.length, 0);
}
