// Til vositalari: sof (toza) funksiyalar — tashqi xizmatlarsiz. Testlar tests/lang.test.mjs da.

const APOS_ALL = /[ʻʼ‘’`´′']/;

/** oʻ/gʻ — bitta harf (ʻ), tutuq belgisi — ʼ. Boshqa apostrof ko'rinishlari birxillashtiriladi. */
export function normalizeApostrophes(str) {
  return String(str)
    .replace(/([OoGg])[ʻʼ‘’`´′']/g, "$1ʻ")
    .replace(/(?<=\p{L})[ʼ‘’`´′'](?=\p{L})/gu, "ʼ");
}

const VOWELS = new Set([..."aeiouAEIOUаеёиоуўэюяыАЕЁИОУЎЭЮЯЫ"]);
const isVowel = (c) => VOWELS.has(c);

/**
 * So'zni harf birliklariga ajratadi: oʻ (unli), gʻ, sh, ch (bitta undosh).
 * Tutuq belgisi (ʼ, ъ, ь) alohida birlik (ap) — u oldingi bo'g'inni yopadi.
 */
export function wordUnits(word) {
  const w = normalizeApostrophes(word);
  const out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const lc = c.toLowerCase();
    const n = (w[i + 1] || "").toLowerCase();
    if ((lc === "o" || lc === "g") && n === "ʻ") { out.push({ t: c + "ʻ", v: lc === "o" }); i += 1; continue; }
    if (lc === "ʼ" || lc === "ъ" || lc === "ь") { out.push({ t: c, v: false, ap: true }); continue; }
    if ((lc === "s" || lc === "c") && n === "h") { out.push({ t: c + w[i + 1], v: false }); i += 1; continue; }
    if (/\p{L}/u.test(c)) out.push({ t: c, v: isVowel(c) });
  }
  return out;
}

export function countSyllables(word) {
  return wordUnits(word).filter(u => u.v).length;
}

/** Bo'g'inlarga ajratish (umumiy qoida: unlilar orasida 1 undosh — keyingi bo'g'inga, 2 va undan ko'p — birinchisi oldingiga). */
export function syllabify(word) {
  const u = wordUnits(word);
  const vpos = [];
  u.forEach((x, i) => { if (x.v) vpos.push(i); });
  if (vpos.length < 2) return [u.map(x => x.t).join("")].filter(Boolean);
  const cuts = [];
  for (let k = 0; k < vpos.length - 1; k++) {
    const a = vpos[k];
    const b = vpos[k + 1];
    let ap = -1;
    for (let i = a + 1; i < b; i++) if (u[i].ap) { ap = i; break; }
    if (ap >= 0) { cuts.push(ap + 1); continue; }   // tutuq oldingi bo'g'inni yopadi: san'-at
    const gap = b - a - 1;
    if (gap <= 1) cuts.push(a + 1);
    else if (gap === 2) cuts.push(a + 2);
    else cuts.push(a + 3);
  }
  const out = [];
  let prev = 0;
  for (const c of cuts) {
    out.push(u.slice(prev, c).map(x => x.t).join(""));
    prev = c;
  }
  out.push(u.slice(prev).map(x => x.t).join(""));
  return out;
}

export function splitWords(text) {
  return String(text || "").match(/[\p{L}ʻʼ'’‘`´′-]+/gu)?.filter(w => /\p{L}/u.test(w)) || [];
}

// ----- Imlo: faqat aniq, bir ma'noli xatolar (h/x) -----
const H_X = {
  xam: "ham", xamma: "hamma", xamda: "hamda", xozir: "hozir", xech: "hech", xar: "har",
  xarakat: "harakat", xisob: "hisob", xayot: "hayot", xurmat: "hurmat", xukumat: "hukumat",
  xamkor: "hamkor", xamisha: "hamisha", xaqiqat: "haqiqat", xaqida: "haqida", xafta: "hafta",
};
const H_X_RE = new RegExp(`(?<![\\p{L}ʻʼ'’])(${Object.keys(H_X).join("|")})(?![\\p{L}ʻʼ'’])`, "giu");

function matchCase(src, rep) {
  if (src.length > 1 && src === src.toUpperCase()) return rep.toUpperCase();
  if (src[0] !== src[0].toLowerCase()) return rep[0].toUpperCase() + rep.slice(1);
  return rep;
}

const isMostlyCyrillic = (t) => {
  const cyr = (t.match(/[А-Яа-яЁёЎўҚқҒғҲҳ]/g) || []).length;
  const lat = (t.match(/[A-Za-z]/g) || []).length;
  return cyr > lat;
};

/** { fixed, notes[] } — notes HTML (code/b) ko'rinishida. */
export function spellingAudit(text) {
  const src = String(text || "");
  if (isMostlyCyrillic(src)) {
    return { fixed: src, notes: ["• Matn kirill alifbosida: h/x va apostrof tekshiruvi faqat lotin imlosi uchun ishlaydi."] };
  }
  const notes = [];
  let fixed = src;
  const counts = new Map();
  fixed = fixed.replace(H_X_RE, (m) => {
    const rep = H_X[m.toLowerCase()];
    const k = `${m.toLowerCase()}→${rep}`;
    counts.set(k, (counts.get(k) || 0) + 1);
    return matchCase(m, rep);
  });
  for (const [k, n] of counts) {
    const [a, b] = k.split("→");
    notes.push(`• <code>${a}</code> → <b>${b}</b> (h/x imlosi${n > 1 ? `, ${n} marta` : ""})`);
  }

  if (/[OoGg][`'’‘´′]/.test(fixed)) {
    notes.push("• <b>Oʻ / Gʻ:</b> oddiy apostrof o‘rniga o‘zbek lotin alifbosidagi <b>ʻ</b> belgisi qo‘llandi.");
  }
  const afterApos = normalizeApostrophes(fixed);
  fixed = afterApos;

  if (/[ \t]+([,.;:!?])/.test(fixed)) {
    notes.push("• <b>Tinish belgilari:</b> belgidan oldingi ortiqcha bo‘shliq olib tashlandi.");
    fixed = fixed.replace(/[ \t]+([,.;:!?])/g, "$1");
  }
  if (/(?<=\p{L})[,;:!?](?=\p{L})/u.test(fixed) || /(?<=\p{Ll}{2})\.(?=\p{Lu})/u.test(fixed)) {
    notes.push("• <b>Tinish belgilari:</b> belgidan keyin bo‘shliq qo‘yildi.");
    fixed = fixed.replace(/(?<=\p{L})([,;:!?])(?=\p{L})/gu, "$1 ").replace(/(?<=\p{Ll}{2})\.(?=\p{Lu})/gu, ". ");
  }
  if (/[ \t]{2,}/.test(fixed)) {
    notes.push("• <b>Bo‘shliq:</b> ketma-ket ortiqcha bo‘shliqlar bittaga keltirildi.");
    fixed = fixed.replace(/[ \t]{2,}/g, " ");
  }
  return { fixed, notes };
}

// ----- Esse: texnik tahlil (baho emas) -----
const STOP = new Set(["bilan", "uchun", "ham", "va", "lekin", "ammo", "yoki", "bu", "shu", "u", "men", "biz", "siz", "ular", "bo'lib", "bo‘lib", "bo'lsa", "kabi", "deb", "esa", "endi", "juda", "yana", "har", "bir", "bor", "yo'q", "emas", "edi", "ekan", "ham,", "uning", "ularning", "bo'ladi", "bo‘ladi", "ya'ni", "yaʼni", "chunki", "agar", "hamda", "mana", "ana"]);

export function essayStats(text) {
  const t = String(text || "").trim();
  const words = splitWords(t);
  const paragraphs = t.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const sentences = t.split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => /\p{L}/u.test(s));
  const lower = words.map(w => normalizeApostrophes(w).toLowerCase());
  const unique = new Set(lower);
  const freq = new Map();
  for (const w of lower) if (w.length >= 4 && !STOP.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  const repeated = [...freq.entries()].filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const noCapital = sentences.filter(s => /^\p{Ll}/u.test(s)).length;
  const lastChar = t.replace(/\s+$/, "").slice(-1);
  const endsOk = /[.!?…"»”)]/.test(lastChar);
  const avgSentence = sentences.length ? Math.round((words.length / sentences.length) * 10) / 10 : 0;
  const longSentences = sentences.filter(s => splitWords(s).length > 30).length;
  return {
    words: words.length,
    sentences: sentences.length,
    paragraphs: paragraphs.length,
    unique: unique.size,
    lexical: words.length ? Math.round((unique.size / words.length) * 100) : 0,
    repeated,
    noCapital,
    endsOk,
    avgSentence,
    longSentences,
  };
}
