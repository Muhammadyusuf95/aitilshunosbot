// 👩‍🏫 Attestatsiya testlari bazasi (src/data/attestatsiya.json) — asosiy baza.json va Milliy sertifikat bazasidan alohida.
// Foydalanuvchi «Attestatsiya testi»ni tanlasa, savollar shu bazadan olinadi. Baza bo'sh bo'lsa — eski usul (asosiy baza) ishlaydi.
import ATT from "./data/attestatsiya.json";
import { buildPool, extractRawList, pickNonRepeating, shuffle, isPollSafe } from "./bank.js";

/** To'liq attestatsiya testi — 40 savol. Boshqa sonlar — «Savol soni / bo'lim» menyusi uchun. */
export const ATTEST_FULL = 40;
export const ATTEST_COUNTS = [10, 20, 30, 40];

/** To'liq test: 40 savol / 50 daqiqa = har savolga 75 soniya. */
export const SEC_PER_QUESTION = 75;

function make(raw) {
  const pool = buildPool(raw, true);
  // «Attestatsiya blok test #2» «#10» dan oldin tursin
  pool.sections = pool.sections.slice().sort((a, b) => a.localeCompare(b, "uz", { numeric: true }));
  return pool;
}

let POOL = make(ATT);

const ATT_RAW = extractRawList(ATT);

/** D1 dagi qo'shimcha savollarni fayldagilarga qo'shadi (takrorlar olib tashlanadi). */
export function setAttestExtra(extra = []) {
  POOL = make(extra.length ? [...ATT_RAW, ...extra] : ATT);
}

/** Faqat fayldagi (D1 siz) savollar — /import uchun manba. */
export function attestBaseList() {
  return make(ATT).all;
}

/** Faqat testlar uchun: bazani almashtirish. */
export function setAttestData(raw) {
  POOL = make(raw);
}

export function attestCount() {
  return POOL.all.length;
}

export function attestSections() {
  return POOL.sections;
}

export function attestSectionCounts() {
  const out = {};
  for (const s of POOL.sections) out[s] = POOL.bySec[s].length;
  return out;
}

export function attestTimeLimit(n) {
  return Math.max(1, n) * SEC_PER_QUESTION;
}

/**
 * Bazadan `count` ta savol: foydalanuvchi ilgari ko'rmaganlari birinchi navbatda, takrorsiz.
 * sectionIdx berilsa — faqat shu bo'limdan (attestSections() indeksi). Baza bo'sh bo'lsa — [].
 */
export async function sampleAttest(db, uid, count = ATTEST_FULL, sectionIdx = null) {
  const wantsSection = sectionIdx !== null && sectionIdx !== undefined;
  const sec = wantsSection ? POOL.sections[sectionIdx] : null;
  if (wantsSection && !sec) return []; // noto'g'ri bo'lim raqami — butun bazaga o'tib ketmaydi
  const pool = sec ? POOL.bySec[sec] : POOL.all;
  if (!pool.length) return [];
  const keep = Math.max(150, Math.min(POOL.all.length, 600));
  return pickNonRepeating(db, uid, pool, count, "seen_at", keep);
}

/** Mavzu bo'yicha (material tugmasi uchun): bo'lim nomi yoki kalit so'z. Topilmasa — bo'sh ro'yxat. */
export function searchAttest(topic, count = 10) {
  const q = String(topic || "").trim().toLowerCase();
  if (!q || !POOL.all.length) return { questions: [], label: null, exactCount: 0 };
  const secs = POOL.sections.filter(s => s.toLowerCase().includes(q));
  let pool = [];
  if (secs.length) for (const s of secs) pool.push(...POOL.bySec[s]);
  else pool = POOL.all.filter(x => x.question.toLowerCase().includes(q) || x.explanation.toLowerCase().includes(q));
  if (!pool.length) return { questions: [], label: null, exactCount: 0 };
  return { questions: shuffle(pool).slice(0, Math.min(count, pool.length)), label: secs.length ? secs.join(", ") : topic, exactCount: pool.length };
}

/** Kanal/botdagi 21:00 «Attestatsiya testi» musobaqasi uchun: quiz-pollga sig'adigan savollar. */
export function attestContestPool() {
  return POOL.all.filter(isPollSafe);
}

/** Hamkor kanal/guruh testlari uchun: butun baza va bo'limlar (hamma savol — pollga yaroqlisi keyin saralanadi). */
export function attestAllQuestions() {
  return POOL.all;
}

export function attestQuestionsOfSection(name) {
  return POOL.bySec[name] || [];
}
