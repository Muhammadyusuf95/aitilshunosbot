// ✍️ Ochiq va yozma savollar javobini tekshirish.
import { cyrillicToLatin } from "./translit.js";

/** Apostrof turlari, katta-kichik harf, kirill-lotin va tinish belgisi farqlari hisobga olinmaydi. */
export function normalizeAnswer(text) {
  return cyrillicToLatin(String(text ?? ""))
    .toLowerCase()
    .replace(/['ʻʼ‘’`´′]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Javob matni yoki {a, b} → qismlar ro'yxati. */
export function answerParts(answer) {
  if (answer && typeof answer === "object") return Object.values(answer).map(v => String(v).trim());
  const s = String(answer ?? "").trim();
  const m = s.match(/^a\)\s*([\s\S]*?)[;\n]?\s*\bb\)\s*([\s\S]*)$/i);
  return m ? [m[1].replace(/;\s*$/, "").trim(), m[2].trim()] : [s];
}

export function formatAnswer(parts) {
  return parts.length > 1 ? parts.map((p, i) => `${"abcd"[i]}) ${p}`).join("; ") : parts[0];
}

/** Uzun, izohli yoki tinish belgisidan iborat javoblarni avtomatik baholab bo'lmaydi — foydalanuvchi o'zi solishtiradi. */
export function needsSelfCheck(parts) {
  return parts.some(p => !normalizeAnswer(p) || p.length > 40 || /[():]/.test(p));
}

export function checkAnswer(parts, input) {
  const text = String(input ?? "").trim();
  let given = [text];
  if (parts.length > 1) {
    const m = text.match(/^a\s*[).]\s*([\s\S]*?)[;,\n]?\s*\bb\s*[).]\s*([\s\S]*)$/i);
    if (m) given = [m[1], m[2]];
    else {
      given = text.split(/[;\n]/).filter(x => x.trim());
      if (given.length !== parts.length) given = text.split(",").filter(x => x.trim());
    }
  }
  if (given.length !== parts.length) return false;
  return parts.every((p, i) => {
    const g = normalizeAnswer(given[i]);
    return !!g && [p, ...p.split("/")].some(v => normalizeAnswer(v) === g);
  });
}
