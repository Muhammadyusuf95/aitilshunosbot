// 🔤 Yangilangan lotin alifbosi (Ö Ğ Ş Ç). Bazadagi matn o'zgarmaydi: faqat Telegramga yuborishda o'giriladi.

// O'girilmaydigan qismlar: kod bloklari, HTML teglar va entity, havolalar, @username, /buyruq
const KEEP = /(<code\b[^>]*>[\s\S]*?<\/code>|<pre\b[^>]*>[\s\S]*?<\/pre>|<[^<>]*>|&#?\w+;|(?:https?:\/\/|t\.me\/|www\.)[^\s<]+|@[A-Za-z0-9_]+|(?<![\p{L}\p{N}])\/[A-Za-z][A-Za-z0-9_]*)/gu;

const convert = s => s
  // g dan keyingi har qanday apostrof — ğ
  .replace(/([gG])[ʻʼ‘’'`´]/g, (_, g) => (g === "g" ? "ğ" : "Ğ"))
  // o: ʻ ‘ ` doim; ’ ' faqat ortidan harf kelsa (yopuvchi qo'shtirnoq buzilmasin)
  .replace(/([oO])(?:[ʻ‘`]|[ʼ’'´](?=\p{L}))/gu, (_, o) => (o === "o" ? "ö" : "Ö"))
  .replace(/[sS][hH]/g, m => (m[0] === "s" ? "ş" : "Ş"))
  .replace(/[cC][hH]/g, m => (m[0] === "c" ? "ç" : "Ç"));

export function toNew(text) {
  return String(text).split(KEEP).map((p, i) => (i % 2 ? p : convert(p))).join("");
}

const NEW_RE = /[öÖğĞşŞçÇ]/;

/** Foydalanuvchi yangi alifboda yozsa — bot ichidagi (eski) yozuvga qaytaradi. */
export function toOld(text) {
  const s = String(text);
  if (!NEW_RE.test(s)) return s;
  return s.replace(/[öÖğĞşŞçÇ]/g, (c, i) => {
    const caps = /\p{Lu}/u.test(s[i + 1] || "");
    return { ö: "o'", Ö: "O'", ğ: "g'", Ğ: "G'", ş: "sh", Ş: caps ? "SH" : "Sh", ç: "ch", Ç: caps ? "CH" : "Ch" }[c];
  });
}

const TEXT_KEYS = new Set(["text", "caption", "question", "explanation", "title", "description", "message_text", "input_field_placeholder", "short_description"]);

/** Telegram so'rovidagi faqat ko'rinadigan matnlarni o'giradi (nusxa qaytaradi). */
export function convertPayload(value, key = "") {
  if (typeof value === "string") return TEXT_KEYS.has(key) || key === "options" || key === "keyboard" ? toNew(value) : value;
  if (Array.isArray(value)) return value.map(v => convertPayload(v, key));
  if (value && typeof value === "object") {
    // entities bilan kelgan matnda o'rinlar (offset) siljib ketadi — tegilmaydi
    if (value.entities || value.caption_entities) return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convertPayload(v, k)]));
  }
  return value;
}

let cache = { db: null, at: 0, on: true };

export async function newAlphabetOn(db) {
  if (cache.db !== db || Date.now() - cache.at > 30_000) {
    let on = true;
    try { on = (await db.kvGet("alifbo", "new")) !== "old"; } catch {}
    cache = { db, at: Date.now(), on };
  }
  return cache.on;
}

export async function setNewAlphabet(db, on) {
  await db.kvSet("alifbo", on ? "new" : "old");
  cache = { db, at: Date.now(), on };
}

/** Kiruvchi update: menyu tugmalari va matnlar bot tushunadigan yozuvga keltiriladi. */
export function normalizeUpdate(update, menuButtons) {
  const fix = s => {
    for (const label of menuButtons) if (s === toNew(label)) return label;
    return toOld(s);
  };
  const m = update?.message;
  if (m?.text) m.text = fix(m.text);
  if (m?.caption) m.caption = fix(m.caption);
  if (update?.inline_query?.query) update.inline_query.query = toOld(update.inline_query.query);
}
