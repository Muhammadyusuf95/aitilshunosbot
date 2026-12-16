// Hamkor kanal/guruhlar uchun test tayyorlash: BMB (asosiy baza), Attestatsiya va Milliy sertifikat bazalaridan
// quiz-pollga yaroqli savollarni tanlaydi. Har bir kanal/guruh uchun savollar takrorlanmaydi (baza tugamaguncha).
import { allQuestions, questionsOfSection, SECTIONS, isPollSafe, pickNonRepeating } from "./bank.js";
import { attestAllQuestions, attestQuestionsOfSection, attestSections } from "./attest_bank.js";
import { milliyAllQuestions, milliyQuestionsOfSection, MILLIY_SECTIONS } from "./milliy_bank.js";

export const PARTNER_BASES = {
  bmb: { key: "bmb", label: "BMB testi", emoji: "🏛" },
  attest: { key: "attest", label: "Attestatsiya", emoji: "👩‍🏫" },
  milliy: { key: "milliy", label: "Milliy sertifikat", emoji: "🎓" },
};
export const BASE_KEYS = Object.keys(PARTNER_BASES);

/** Bitta testdagi eng ko'p savol (Durable Object xotirasi va Telegram chegaralari uchun). */
export const MAX_QUESTIONS = 100;
export const COUNT_CHOICES = [5, 10, 15, 20, 30, 40, 50, 100];
/** Har savolga beriladigan vaqt (soniya) variantlari. */
export const PER_CHOICES = [15, 20, 30, 45, 60];
export const DEFAULT_PER = 30;
/** Bir kanal/guruhga kuniga yuboriladigan testlar soni. */
export const MAX_TESTS_PER_DAY = 10;

function rawAll(base) {
  if (base === "bmb") return allQuestions();
  if (base === "attest") return attestAllQuestions();
  if (base === "milliy") return milliyAllQuestions();
  return [];
}

function rawSection(base, name) {
  if (base === "bmb") return questionsOfSection(name);
  if (base === "attest") return attestQuestionsOfSection(name);
  if (base === "milliy") return milliyQuestionsOfSection(name);
  return [];
}

function rawSectionNames(base) {
  if (base === "bmb") return SECTIONS;
  if (base === "attest") return attestSections();
  if (base === "milliy") return MILLIY_SECTIONS;
  return [];
}

/** Quiz-pollga sig'adigan savollar (matnli/ochiq savollar chiqarib tashlanadi). */
export function pollPool(base, sectionName = null) {
  const list = sectionName ? rawSection(base, sectionName) : rawAll(base);
  return list.filter(isPollSafe);
}

/** Bo'limlar: faqat pollga yaroqli savoli bor bo'limlar, [{ name, n }]. */
export function pollSections(base) {
  const out = [];
  for (const name of rawSectionNames(base)) {
    const n = pollPool(base, name).length;
    if (n > 0) out.push({ name, n });
  }
  return out;
}

export function baseSize(base) {
  return pollPool(base).length;
}

const isLit = (q) => String(q.bolim || "").toLowerCase().includes("adabiyot");

/** Savollarni xotiradan ixcham ko'rinishga o'tkazadi (Durable Object va channel_tests uchun). */
export function packQuestion(q) {
  return {
    question: q.question,
    options: q.options.slice(),
    correct_option_id: q.correct_option_id,
    explanation: String(q.explanation || "").slice(0, 200),
    bolim: q.bolim || "",
  };
}

/**
 * `count` ta savol tanlaydi.
 * - sectionName berilsa — faqat shu bo'limdan;
 * - BMB bazasida bo'limsiz tanlansa — BMB tuzilmasi: 2/3 til, 1/3 adabiyot (yetarli bo'lsa);
 * - aks holda butun bazadan. Har bir chat uchun ilgari tanlanmaganlar birinchi navbatda.
 */
export async function pickPartnerQuestions(db, chatId, base, count, sectionName = null) {
  const want = Math.max(1, Math.min(MAX_QUESTIONS, Math.floor(Number(count) || 0)));
  const pool = pollPool(base, sectionName);
  if (!pool.length) return [];
  const key = `chat${chatId}`;
  const prefix = `seen_pt_${base}`;
  const keep = Math.max(150, Math.min(pool.length, 600));
  if (base === "bmb" && !sectionName) {
    const lit = pool.filter(isLit);
    const lang = pool.filter(q => !isLit(q));
    const nLit = Math.round(want / 3);
    const nLang = want - nLit;
    if (nLit >= 1 && lit.length >= nLit && lang.length >= nLang) {
      const a = await pickNonRepeating(db, key, lang, nLang, prefix, keep);
      const b = await pickNonRepeating(db, key, lit, nLit, prefix, keep);
      return [...a, ...b].map(packQuestion);
    }
  }
  const picked = await pickNonRepeating(db, key, pool, want, prefix, keep);
  return picked.map(packQuestion);
}
