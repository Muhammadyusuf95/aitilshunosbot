// 🎓 Milliy sertifikat testlari bazasi (src/data/milliy_test.json) — asosiy baza.json dan butunlay alohida.
// Foydalanuvchi «Milliy sertifikat testi»ni tanlasa, kerakli miqdordagi savol shu bazadan olinadi.
import MILLIY from "./data/milliy_test.json";
import { buildPool, extractRawList, pickNonRepeating, shuffle } from "./bank.js";

const MILLIY_RAW = extractRawList(MILLIY);
let POOL = buildPool(MILLIY, true);

/** Bir martalik testda tanlash mumkin bo'lgan savollar soni. */
export const MILLIY_COUNTS = [10, 20, 30, 50];

/** Bitta savolga ajratiladigan vaqt (sekund) — eski «Mock»dagi 25 savol / 30 daqiqa nisbati. */
export const SEC_PER_QUESTION = 72;

export let MILLIY_SECTIONS = POOL.sections;

/** D1 dagi qo'shimcha savollarni fayldagilarga qo'shadi (takrorlar olib tashlanadi). */
export function setMilliyExtra(extra = []) {
  POOL = extra.length ? buildPool([...MILLIY_RAW, ...extra], true) : buildPool(MILLIY, true);
  MILLIY_SECTIONS = POOL.sections;
}

/** Faqat fayldagi (D1 siz) savollar — /import uchun manba. */
export function milliyBaseList() {
  return buildPool(MILLIY, true).all;
}

export function milliyCount() {
  return POOL.all.length;
}

export function milliySectionCounts() {
  const out = {};
  for (const s of MILLIY_SECTIONS) out[s] = POOL.bySec[s].length;
  return out;
}

export function milliyTimeLimit(n) {
  return Math.max(1, n) * SEC_PER_QUESTION;
}

/**
 * Bazadan `count` ta savol: foydalanuvchi ilgari ko'rmaganlari birinchi navbatda, takrorsiz.
 * sectionIdx berilsa — faqat shu bo'limdan (MILLIY_SECTIONS indeksi). Baza bo'sh bo'lsa — [].
 */
export async function sampleMilliy(db, uid, count = 25, sectionIdx = null) {
  const wantsSection = sectionIdx !== null && sectionIdx !== undefined;
  const sec = wantsSection ? MILLIY_SECTIONS[sectionIdx] : null;
  if (wantsSection && !sec) return []; // noto'g'ri bo'lim raqami — butun bazaga o'tib ketmaydi
  const pool = sec ? POOL.bySec[sec] : POOL.all;
  if (!pool.length) return [];
  const keep = Math.max(150, Math.min(POOL.all.length, 600));
  return pickNonRepeating(db, uid, pool, count, "seen_mq", keep);
}

/** Mavzu bo'yicha (dars/material tugmasi uchun): bo'lim nomi yoki kalit so'z. Topilmasa — bo'sh ro'yxat (boshqa bazaga o'tilmaydi). */
export function searchMilliy(topic, count = 10) {
  const q = String(topic || "").trim().toLowerCase();
  if (!q || !POOL.all.length) return { questions: [], label: null, exactCount: 0 };
  const secs = MILLIY_SECTIONS.filter(s => s.toLowerCase().includes(q));
  let pool = [];
  if (secs.length) for (const s of secs) pool.push(...POOL.bySec[s]);
  else pool = POOL.all.filter(x => x.question.toLowerCase().includes(q) || x.explanation.toLowerCase().includes(q));
  if (!pool.length) return { questions: [], label: null, exactCount: 0 };
  return { questions: shuffle(pool).slice(0, Math.min(count, pool.length)), label: secs.length ? secs.join(", ") : topic, exactCount: pool.length };
}

/** Hamkor kanal/guruh testlari uchun: butun baza va bo'limlar (hamma savol — pollga yaroqlisi keyin saralanadi). */
export function milliyAllQuestions() {
  return POOL.all;
}

export function milliyQuestionsOfSection(name) {
  return POOL.bySec[name] || [];
}
