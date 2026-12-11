import BAZA from "./data/baza.json";
import { tashkentDate } from "./config.js";

export function extractRawList(input) {
  const data =
    input && typeof input === "object" && "default" in input && !Array.isArray(input)
      ? input.default
      : input;

  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];

  for (const key of ["questions", "tests", "items", "data", "baza", "savollar"]) {
    if (Array.isArray(data[key])) return data[key];
  }

  const combined = [];
  for (const [secName, val] of Object.entries(data)) {
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === "object") {
          combined.push({ bolim: secName, ...item });
        }
      }
    }
  }
  return combined;
}

export function validateQuestion(q, allowText = false) {
  if (!q || typeof q !== "object") return null;

  const question = String(
    q.question ?? q.savol ?? q.text ?? q.q ?? q.matn ?? q.title ?? ""
  ).trim();
  if (!question) return null;

  // Ochiq va yozma savollar (variantsiz): javob foydalanuvchidan matn bo'lib olinadi
  if (allowText && (q.type === "open" || q.type === "yozma")) {
    if (!q.answer) return null;
    const passage = String(q.parcha ?? "").trim();
    return {
      type: "text",
      question,
      answer: q.answer,
      explanation: String(q.explanation ?? "").trim(),
      bolim: String(q.bolim ?? "Umumiy").trim() || "Umumiy",
      ...(passage ? { parcha: passage } : {}),
    };
  }

  let rawOpts = q.options ?? q.variantlar ?? q.variants ?? q.opts ?? q.answers ?? q.choices;
  if (!Array.isArray(rawOpts)) {
    if (rawOpts && typeof rawOpts === "object") {
      rawOpts = ["A", "B", "C", "D", "a", "b", "c", "d"]
        .filter(k => k in rawOpts)
        .slice(0, 4)
        .map(k => rawOpts[k]);
    } else if (("a" in q && "b" in q) || ("A" in q && "B" in q)) {
      rawOpts = [q.a ?? q.A, q.b ?? q.B, q.c ?? q.C, q.d ?? q.D].filter(
        v => v !== undefined && v !== null
      );
    }
  }

  if (!Array.isArray(rawOpts) || rawOpts.length < 2) return null;

  const options = rawOpts
    .slice(0, allowText ? 6 : 4) // 6 variant faqat Milliy bazada (asosiy baza tugmalari A–D)
    .map(o =>
      (typeof o === "object" && o !== null
        ? String(o.text ?? o.label ?? o.value ?? "")
        : String(o ?? "")
      ).trim()
    )
    .filter(Boolean);

  if (options.length < 2) return null;

  const rawAns =
    q.correct_option_id ?? q.correct ?? q.answer ?? q.javob ?? q.ans ?? q.togri_javob ?? q.right ?? 0;
  let correct = 0;

  if (typeof rawAns === "number" && Number.isInteger(rawAns)) {
    if (options.length > 4 && rawAns >= 0 && rawAns < options.length) correct = rawAns;
    else correct = rawAns >= 0 && rawAns <= 3 ? rawAns : rawAns >= 1 && rawAns <= 4 ? rawAns - 1 : 0;
  } else {
    const ansStr = String(rawAns).trim();
    const upper = ansStr.toUpperCase();
    if (["A", "B", "C", "D"].includes(upper)) {
      correct = ["A", "B", "C", "D"].indexOf(upper);
    } else if (/^[0-3]$/.test(ansStr)) {
      correct = Number(ansStr);
    } else if (ansStr === "4") {
      correct = 3;
    } else {
      const idx = options.findIndex(o => o.toLowerCase() === ansStr.toLowerCase());
      correct = idx >= 0 ? idx : 0;
    }
  }

  if (correct < 0 || correct >= options.length) correct = 0;

  // Ixtiyoriy: uzun matn/she'r — savoldan oldin alohida xabar bo'lib yuboriladi (Telegram 4096 belgi chegarasi uchun)
  const parcha = String(q.parcha ?? "").trim();

  return {
    question,
    options,
    correct_option_id: correct,
    explanation: String(q.explanation ?? q.izoh ?? q.tushuntirish ?? q.comment ?? "").trim(),
    bolim: String(q.bolim ?? q.section ?? q.category ?? q.mavzu ?? "Umumiy").trim() || "Umumiy",
    ...(parcha ? { parcha } : {}),
  };
}

/** Savollar ro'yxatini tekshirib, takrorlarsiz hovuz quradi: { all, bySec, sections }. Asosiy va Milliy sertifikat bazalari uchun umumiy. */
export function buildPool(input, keyWithOptions = false) {
  const all = [];
  const bySec = {};
  const seen = new Set();
  const list = extractRawList(input);
  // Matnlar bloki: { "..._matn_...": "matn" } — savollar ularga matn_id orqali bog'lanadi
  const passages = {};
  for (const item of list) {
    if (!item || item.question) continue;
    for (const [k, val] of Object.entries(item)) if (k.includes("_matn_")) passages[k] = val;
  }
  for (const q of list) {
    const text = q?.matn_id && !q.parcha ? passages[q.matn_id] : null;
    const v = validateQuestion(text ? { ...q, parcha: text } : q, keyWithOptions);
    if (!v) continue;
    // Bir xil savol matni ikki marta kirib qolmasin (bazada takrorlar bor).
    // keyWithOptions: «Imloviy jihatdan to'g'ri yozilgan qatorni toping» kabi bir xil sarlavhali, lekin variantlari boshqa savollar takror hisoblanmasin.
    if (keyWithOptions) v.kopt = 1;
    const key = questionKey(v);
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(v);
    if (!bySec[v.bolim]) bySec[v.bolim] = [];
    bySec[v.bolim].push(v);
  }
  return { all, bySec, sections: Object.keys(bySec).sort() };
}

const BAZA_RAW = extractRawList(BAZA);
let MAIN = buildPool(BAZA);
let ALL = MAIN.all;
let BY_SEC = MAIN.bySec;

export let SECTIONS = MAIN.sections;

/**
 * D1 (bank_questions jadvali) dagi qo'shimcha savollarni asosiy bazaga qo'shadi.
 * Faylga bog'langan savollar (src/data/baza.json) o'zgarmaydi; takrorlar buildPool ichida olib tashlanadi.
 * extra bo'sh bo'lsa — faqat fayldagi savollar qoladi.
 */
export function setMainExtra(extra = []) {
  MAIN = extra.length ? buildPool([...BAZA_RAW, ...extra]) : buildPool(BAZA);
  ALL = MAIN.all;
  BY_SEC = MAIN.bySec;
  SECTIONS = MAIN.sections;
}

/** Faqat fayldagi (D1 siz) asosiy baza savollari — /import uchun manba. */
export function mainBaseList() {
  return buildPool(BAZA).all;
}

export function sectionCounts() {
  const out = {};
  for (const s of SECTIONS) out[s] = BY_SEC[s].length;
  return out;
}

export function totalCount() {
  return ALL.length;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sampleQuestions(section = null, count = 10) {
  const pool = section && BY_SEC[section] ? BY_SEC[section] : ALL;
  if (!pool.length) return [];
  return shuffle(pool).slice(0, Math.min(count, pool.length));
}

export async function pickNonRepeating(db, uid, pool, count, kvPrefix = "seen_q", keepLast = 150) {
  if (!pool.length) return [];
  const target = Math.min(count, pool.length);
  if (!db || !uid) return shuffle(pool).slice(0, target);

  let seenList = [];
  try {
    const raw = await db.kvGet(`${kvPrefix}:${uid}`, "[]");
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) seenList = parsed;
  } catch {}

  const seenSet = new Set(seenList);
  const unseen = [];
  const seen = [];
  for (const q of pool) {
    if (seenSet.has(questionKey(q))) seen.push(q);
    else unseen.push(q);
  }

  let picked = shuffle(unseen).slice(0, target);
  if (picked.length < target) {
    picked = picked.concat(shuffle(seen).slice(0, target - picked.length));
  }

  const newKeys = picked.map(questionKey);
  const updated = [...new Set([...seenList, ...newKeys])].slice(-keepLast);
  try {
    await db.kvSet(`${kvPrefix}:${uid}`, JSON.stringify(updated));
  } catch {}

  return picked;
}

export async function smartSampleQuestions(db, uid, section = null, count = 10) {
  const pool = section && BY_SEC[section] ? BY_SEC[section] : ALL;
  return pickNonRepeating(db, uid, pool, count);
}

export async function sampleBmb30(db, uid) {
  if (!ALL.length) return [];
  const litPool = [];
  const langPool = [];

  for (const q of ALL) {
    if (q.bolim.toLowerCase().includes("adabiyot")) litPool.push(q);
    else langPool.push(q);
  }

  if (litPool.length >= 10 && langPool.length >= 20) {
    const langPart = await pickNonRepeating(db, uid, langPool, 20);
    const litPart = await pickNonRepeating(db, uid, litPool, 10);
    return [...langPart, ...litPart];
  }
  return pickNonRepeating(db, uid, ALL, 30);
}

export async function sampleAttestatsiya(db, uid, count = 40) {
  return pickNonRepeating(db, uid, ALL, count);
}

export function searchTopicQuestions(topic, count = 10) {
  const qNorm = String(topic || "").trim().toLowerCase();
  if (!qNorm) {
    return { questions: sampleQuestions(null, count), matchedLabel: null, exactCount: ALL.length };
  }

  const matchedSecs = SECTIONS.filter(s => s.toLowerCase().includes(qNorm));
  let pool = [];
  let matchedLabel = null;

  if (matchedSecs.length) {
    matchedLabel = matchedSecs.join(", ");
    for (const s of matchedSecs) pool.push(...BY_SEC[s]);
  } else {
    pool = ALL.filter(
      q =>
        q.bolim.toLowerCase().includes(qNorm) ||
        q.question.toLowerCase().includes(qNorm) ||
        q.explanation.toLowerCase().includes(qNorm)
    );
    if (pool.length) matchedLabel = topic;
  }

  const exactCount = pool.length;
  if (!pool.length) {
    return { questions: sampleQuestions(null, count), matchedLabel: null, exactCount: 0 };
  }

  let picked = shuffle(pool).slice(0, Math.min(count, pool.length));
  if (picked.length < count && ALL.length > picked.length) {
    const usedKeys = new Set(picked.map(questionKey));
    const rest = shuffle(ALL.filter(q => !usedKeys.has(questionKey(q))));
    picked = picked.concat(rest.slice(0, count - picked.length));
  }
  return { questions: picked, matchedLabel, exactCount };
}

export function dailyQuestion(today = null) {
  if (!ALL.length) return null;
  today = today || tashkentDate();
  let h = 2166136261;
  for (let i = 0; i < today.length; i++) {
    h ^= today.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Kun savoli kanalga quiz-poll bo'lib ketadi — shuning uchun poll chegarasiga sig'adigan savollardan tanlanadi
  const pool = ALL.filter(isPollSafe);
  const src = pool.length ? pool : ALL;
  return src[(h >>> 0) % src.length];
}

export function questionKey(q) {
  const s = ((q.question || "").trim() + (q.type === "text" ? "||" + JSON.stringify(q.answer) : "") + (q.kopt && Array.isArray(q.options) ? "||" + q.options.join("|") : "")).toLowerCase();
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}


// ===== v15: umumiy yordamchilar (musobaqa, kanal viktorinasi, aralashtirish xavfsizligi) =====

/** Telegram quiz-poll cheklovlari: savol <= 300 (prefiks uchun 8 belgi zaxira), variant <= 100, 2-4 ta, takrorsiz. */
export function isPollSafe(q) {
  if (!q || !q.question || q.question.length > 292 || q.parcha) return false; // matnli savol pollga sig'maydi
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 10) return false;
  if (q.options.some(o => !o || o.length > 100)) return false;
  const low = q.options.map(o => o.trim().toLowerCase());
  return new Set(low).size === low.length;
}

const POSITIONAL_RE = /barcha|hammasi|ikkalasi|ikkisi|yuqoridagi|quyidagi|hech\s*biri|\b[a-dA-D]\s*(?:va|,|-)\s*[a-dA-D]\b|javob\s+yo['ʻ’`]q/i;

/** "Barchasi", "A va B" kabi variantlar joyi o'zgarsa ma'nosini yo'qotadi — bunday savollarda tartib saqlanadi. */
export function safeToShuffle(q) {
  return !q.options.some(o => POSITIONAL_RE.test(o));
}

/** Variantlarni (mumkin bo'lsa) aralashtiradi. { options, correct } qaytaradi. */
export function shuffleOptions(q, rng = Math.random) {
  const idx = q.options.map((_, i) => i);
  if (safeToShuffle(q)) {
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
  }
  return { options: idx.map(i => q.options[i]), correct: idx.indexOf(q.correct_option_id) };
}

export function allQuestions() { return ALL; }
export function questionsOfSection(name) { return BY_SEC[name] || []; }
export function pollEligible() { return ALL.filter(isPollSafe); }

/** Deterministik tasodifiy sonlar generatori (bir kun uchun hamma uchun bir xil savollar). */
export function seededRng(seedStr) {
  let h = 1779033703 ^ String(seedStr).length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ String(seedStr).charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
