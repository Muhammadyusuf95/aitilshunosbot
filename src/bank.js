import BAZA from "./data/baza.json";
import { tashkentDate } from "./config.js";

function extractRawList(input) {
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

export function validateQuestion(q) {
  if (!q || typeof q !== "object") return null;

  const question = String(
    q.question ?? q.savol ?? q.text ?? q.q ?? q.matn ?? q.title ?? ""
  ).trim();
  if (!question) return null;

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
    .slice(0, 4)
    .map(o =>
      (typeof o === "object" && o !== null
        ? String(o.text ?? o.label ?? o.value ?? "")
        : String(o ?? "")
      ).trim()
    )
    .filter(Boolean);

  if (options.length < 2) return null;
  while (options.length < 4) options.push("—");

  const rawAns =
    q.correct_option_id ?? q.correct ?? q.answer ?? q.javob ?? q.ans ?? q.togri_javob ?? q.right ?? 0;
  let correct = 0;

  if (typeof rawAns === "number" && Number.isInteger(rawAns)) {
    correct = rawAns >= 0 && rawAns <= 3 ? rawAns : rawAns >= 1 && rawAns <= 4 ? rawAns - 1 : 0;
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

  return {
    question,
    options,
    correct_option_id: correct,
    explanation: String(q.explanation ?? q.izoh ?? q.tushuntirish ?? q.comment ?? "").trim(),
    bolim: String(q.bolim ?? q.section ?? q.category ?? q.mavzu ?? "Umumiy").trim() || "Umumiy",
  };
}

const RAW = extractRawList(BAZA);
const ALL = [];
const BY_SEC = {};

for (const q of RAW) {
  const v = validateQuestion(q);
  if (v) {
    ALL.push(v);
    if (!BY_SEC[v.bolim]) BY_SEC[v.bolim] = [];
    BY_SEC[v.bolim].push(v);
  }
}

export const SECTIONS = Object.keys(BY_SEC).sort();

export function sectionCounts() {
  const out = {};
  for (const s of SECTIONS) out[s] = BY_SEC[s].length;
  return out;
}

export function totalCount() {
  return ALL.length;
}

function shuffle(arr) {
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

async function pickNonRepeating(db, uid, pool, count) {
  if (!pool.length) return [];
  const target = Math.min(count, pool.length);
  if (!db || !uid) return shuffle(pool).slice(0, target);

  let seenList = [];
  try {
    const raw = await db.kvGet(`seen_q:${uid}`, "[]");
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
  const updated = [...new Set([...seenList, ...newKeys])].slice(-150);
  try {
    await db.kvSet(`seen_q:${uid}`, JSON.stringify(updated));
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

export async function sampleAttestatsiya(db, uid, count = 35) {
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
  return ALL[(h >>> 0) % ALL.length];
}

export function questionKey(q) {
  const s = (q.question || "").trim().toLowerCase();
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
