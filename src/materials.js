// 📚 Online dars materiallari (D1): Attestatsiya, BMBA imtihoni va Milliy sertifikat bo'limlari.
// Admin bot ichida /material buyrug'i bilan matn, fayl (hujjat, rasm, video, audio) yoki havola qo'shadi;
// material darhol o'z bo'limida ko'rinadi. Jadval bot ishga tushganda o'zi yaratiladi.

/** Doimiy bo'limlar. test — bo'lim ichidagi «Shu bo'lim testi» tugmasi ochadigan mavjud menyu. */
export const MAT_SECTIONS = {
  attest: { nom: "Attestatsiya", emoji: "👩‍🏫", test: "cert:an" },
  bmba: { nom: "BMBA imtihoni", emoji: "🎯", test: "cert:bmb30" },
  milliy: { nom: "Milliy sertifikat", emoji: "🎓", test: "cert:mn" },
};
export const MAT_KEYS = Object.keys(MAT_SECTIONS);

const ALIASES = {
  attest: "attest", attestatsiya: "attest", attestat: "attest",
  bmba: "bmba", bmb: "bmba", bmbimtihoni: "bmba", bmbaimtihoni: "bmba",
  milliy: "milliy", sertifikat: "milliy", milliysertifikat: "milliy",
};

/** Foydalanuvchi yozgan bo'lim nomini ichki kalitga aylantiradi (yoki null). */
export function matSection(raw) {
  const k = String(raw || "").toLowerCase().replace(/[^a-z]/g, "");
  return ALIASES[k] || null;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS lesson_materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bolim TEXT NOT NULL,
    nom TEXT NOT NULL,
    matn TEXT,
    havola TEXT,
    fayl TEXT,
    fayl_turi TEXT,
    created_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lm_bolim ON lesson_materials(bolim)`,
];

export async function ensureMaterialsTable(db) {
  if (globalThis.__aitMatTable) return;
  for (const sql of DDL) await db.run(sql);
  globalThis.__aitMatTable = true;
}

/** Faqat testlar uchun. */
export function _resetMaterials() {
  globalThis.__aitMatTable = false;
}

export async function addMaterial(db, m) {
  await ensureMaterialsTable(db);
  await db.run(
    "INSERT INTO lesson_materials (bolim, nom, matn, havola, fayl, fayl_turi, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [m.bolim, String(m.nom).slice(0, 120), m.matn || "", m.havola || "", m.fayl || "", m.fayl_turi || "", Math.floor(Date.now() / 1000)]
  );
  const r = await db.one("SELECT MAX(id) AS id FROM lesson_materials WHERE bolim = ?", [m.bolim]);
  return Number(r?.id || 0);
}

export async function getMaterial(db, id) {
  await ensureMaterialsTable(db);
  return db.one("SELECT * FROM lesson_materials WHERE id = ?", [Number(id)]);
}

export async function deleteMaterial(db, id) {
  await ensureMaterialsTable(db);
  return (await db.run("DELETE FROM lesson_materials WHERE id = ?", [Number(id)])) > 0;
}

export async function listMaterials(db, bolim, offset = 0, limit = 10) {
  await ensureMaterialsTable(db);
  return db.all(
    "SELECT id, nom, fayl_turi, havola FROM lesson_materials WHERE bolim = ? ORDER BY id LIMIT ? OFFSET ?",
    [bolim, limit, offset]
  );
}

/** { attest: n, bmba: n, milliy: n } */
export async function materialCounts(db) {
  const out = Object.fromEntries(MAT_KEYS.map(k => [k, 0]));
  try {
    await ensureMaterialsTable(db);
    const rows = await db.all("SELECT bolim, COUNT(*) AS n FROM lesson_materials GROUP BY bolim");
    for (const r of rows) if (r.bolim in out) out[r.bolim] = Number(r.n || 0);
  } catch (e) {
    console.error("materialCounts:", e?.message || e);
  }
  return out;
}

/** Har bo'limdagi so'nggi mavzular nomi (/start uchun). */
export async function recentTitles(db, perSection = 3) {
  const out = Object.fromEntries(MAT_KEYS.map(k => [k, []]));
  try {
    await ensureMaterialsTable(db);
    for (const k of MAT_KEYS) {
      const rows = await db.all("SELECT nom FROM lesson_materials WHERE bolim = ? ORDER BY id DESC LIMIT ?", [k, perSection]);
      out[k] = rows.map(r => r.nom);
    }
  } catch (e) {
    console.error("recentTitles:", e?.message || e);
  }
  return out;
}

/** Xabardagi fayl: { fayl, fayl_turi } yoki null. */
export function fileOf(msg) {
  if (!msg) return null;
  if (msg.document) return { fayl: msg.document.file_id, fayl_turi: "document" };
  if (msg.video) return { fayl: msg.video.file_id, fayl_turi: "video" };
  if (msg.audio) return { fayl: msg.audio.file_id, fayl_turi: "audio" };
  if (msg.voice) return { fayl: msg.voice.file_id, fayl_turi: "voice" };
  if (Array.isArray(msg.photo) && msg.photo.length) return { fayl: msg.photo[msg.photo.length - 1].file_id, fayl_turi: "photo" };
  return null;
}

const URL_RE = /^https?:\/\/\S+$/i;

/**
 * /material <bo'lim> <nom>
 * qolgan qatorlar — matn (yoki bitta havola)
 * Fayl: xabarning o'zida (izohda buyruq) yoki buyruq javob (reply) qilingan xabarda.
 * Qaytaradi: { m } yoki { error }.
 */
export function parseMaterial(msg) {
  const text = String(msg.text || msg.caption || "").trim();
  const lines = text.split(/\r?\n/);
  const head = (lines.shift() || "").replace(/^\/material(@\w+)?/i, "").trim().split(/\s+/).filter(Boolean);
  const bolim = matSection(head[0]);
  if (!bolim) return { error: "Bo'lim nomi noto'g'ri. Mumkin: attest, bmba, milliy." };
  const nom = head.slice(1).join(" ").trim();
  if (!nom) return { error: "Material (mavzu) nomini yozing: <code>/material bmba Mavzu nomi</code>" };

  let body = lines.join("\n").trim();
  let file = fileOf(msg);
  const reply = msg.reply_to_message;
  if (reply) {
    file = file || fileOf(reply);
    if (!body) body = String(reply.text || reply.caption || "").trim();
  }
  let havola = "";
  const urlLine = body.split(/\r?\n/).map(s => s.trim()).find(s => URL_RE.test(s));
  if (urlLine && body.trim() === urlLine) { havola = urlLine; body = ""; }
  else if (urlLine && /^(havola|link)\s*:/im.test(body)) {
    havola = urlLine;
    body = body.replace(/^(havola|link)\s*:.*$/im, "").trim();
  }
  if (!body && !havola && !file) return { error: "Material bo'sh: matn, havola yoki fayl kerak." };
  return { m: { bolim, nom, matn: body.slice(0, 20000), havola, fayl: file?.fayl || "", fayl_turi: file?.fayl_turi || "" } };
}

export const MATERIAL_HELP =
  "📚 <b>Online darsga material qo'shish</b> (faqat admin)\n\n" +
  "Bo'limlar: <code>attest</code> (Attestatsiya), <code>bmba</code> (BMBA imtihoni), <code>milliy</code> (Milliy sertifikat).\n\n" +
  "<b>1) Matnli material</b>\n<pre>/material bmba Fe'l nisbatlari\nDars matni shu yerda...</pre>\n" +
  "<b>2) Fayl (PDF, rasm, video, audio)</b> — faylni yuboring, izohiga yozing:\n<code>/material attest Attestatsiya 2024 savollari</code>\n" +
  "<b>3) Kanal yoki boshqa joydagi xabar</b> — xabarni botga forward qiling, keyin unga <i>javob (reply)</i> qilib yozing:\n<code>/material milliy Esse yozish qoidalari</code>\n" +
  "<b>4) Havola</b>\n<pre>/material milliy Video dars\nhttps://youtu.be/...</pre>\n" +
  "Ro'yxat: <code>/materiallar</code> · O'chirish: <code>/materialdel 12</code>";
