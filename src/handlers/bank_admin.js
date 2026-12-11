// 🛠 Admin: savollar omborini (D1) boshqarish — /import, /addtest, /testlar, /reload.
import { esc } from "../textfmt.js";
import {
  BANKS, bankName, normalizeList, insertRows, countRows, refreshBanks, bumpBankVersion, extraCounts,
} from "../bank_store.js";
import { extractRawList } from "../bank.js";

const NAMES = "<code>baza</code> (asosiy), <code>milliy</code>, <code>attest</code>";

export const IMPORT_HELP =
  "📥 <b>Savollarni D1 ga import qilish</b>\n\n" +
  "1) Fayldagi savollarni ko'chirish: <code>/import milliy</code> (yoki <code>baza</code>, <code>attest</code>)\n" +
  "2) Yangi JSON fayl: faylni shu yerga <b>hujjat</b> qilib yuboring, izohiga <code>/import milliy</code> yozing.\n\n" +
  `Bazalar: ${NAMES}.\n` +
  "Takroriy savollar avtomatik o'tkazib yuboriladi, buyruqni qayta yuborish xavfsiz.";

/** /import <baza> — bot ichidagi (src/data/*.json) savollarni D1 ga ko'chiradi. Katta bo'lsa — bir necha marta yuboriladi. */
export async function importBundled(ctx, chatId, arg) {
  const bank = bankName(arg);
  if (!bank) return ctx.tg.sendHtml(chatId, IMPORT_HELP);
  const { rows } = normalizeList(BANKS[bank].base(), bank);
  if (!rows.length) {
    return ctx.tg.sendHtml(chatId, `ℹ️ ${BANKS[bank].label}: faylda ko'chiriladigan savol yo'q.`);
  }
  const key = `import_off:${bank}`;
  let from = Number(await ctx.db.kvGet(key, 0)) || 0;
  if (from >= rows.length) from = 0;
  const r = await insertRows(ctx.db, bank, rows, from);
  await ctx.db.kvSet(key, r.done ? 0 : r.next);
  await refreshBanks(ctx.db, true);
  const total = await countRows(ctx.db, bank);
  const msg = r.done
    ? `✅ <b>${BANKS[bank].label}</b>: fayldagi ${rows.length} ta savol ko'rib chiqildi, yangi qo'shilgani: <b>${r.added}</b>.\nD1 dagi jami: <b>${total}</b>.`
    : `⏳ <b>${BANKS[bank].label}</b>: ${r.next}/${rows.length} ko'rib chiqildi (yangi: ${r.added}).\nDavom ettirish: <code>/import ${bank}</code> ni yana yuboring.`;
  await ctx.tg.sendHtml(chatId, msg);
}

/** Admin yuborgan JSON hujjatni import qiladi (izoh: /import <baza>). */
export async function importFromDocument(ctx, chatId, msg, caption) {
  const bank = bankName(caption.split(/\s+/)[1]);
  if (!bank) return ctx.tg.sendHtml(chatId, IMPORT_HELP);
  const doc = msg.document;
  let list;
  try {
    const text = await ctx.tg.downloadText(doc.file_id);
    list = extractRawList(JSON.parse(text));
  } catch (e) {
    return ctx.tg.sendHtml(chatId, `❌ Faylni o'qib bo'lmadi: ${esc(e.message)}\nFayl to'g'ri JSON bo'lishi kerak (savollar ro'yxati yoki {"tests": [...]}).`);
  }
  const { rows, valid } = normalizeList(list, bank);
  if (!rows.length) {
    return ctx.tg.sendHtml(chatId, `❌ Fayldan bitta ham yaroqli savol topilmadi (jami yozuv: ${list.length}).\nHar bir savolda <code>question</code>, <code>options</code> va <code>correct_option_id</code> bo'lishi kerak.`);
  }
  const key = `import_off:file:${doc.file_unique_id || doc.file_id}`;
  let from = Number(await ctx.db.kvGet(key, 0)) || 0;
  if (from >= rows.length) from = 0;
  const r = await insertRows(ctx.db, bank, rows, from);
  await ctx.db.kvSet(key, r.done ? 0 : r.next);
  await refreshBanks(ctx.db, true);
  const skipped = list.length - valid;
  const total = await countRows(ctx.db, bank);
  const tail = skipped > 0 ? `\n⚠️ Yaroqsiz yoki takroriy yozuvlar: ${skipped} ta (o'tkazib yuborildi).` : "";
  await ctx.tg.sendHtml(
    chatId,
    r.done
      ? `✅ <b>${BANKS[bank].label}</b>: faylda ${rows.length} ta yaroqli savol, yangi qo'shilgani: <b>${r.added}</b>.\nD1 dagi jami: <b>${total}</b>.${tail}`
      : `⏳ <b>${BANKS[bank].label}</b>: ${r.next}/${rows.length} ko'rib chiqildi (yangi: ${r.added}).\nDavom ettirish: <b>shu faylni yana bir marta yuboring</b> (izohi o'sha: <code>/import ${bank}</code>).`
  );
}

const OPT_RE = /^\(?([A-Fa-f])[\)\.:]\s*(.+)$/;

/**
 * /addtest baza [bo'lim]
 * Savol matni
 * A) ...
 * B) ...
 * Javob: B
 * Izoh: ... (ixtiyoriy)
 */
export function parseAddTest(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim());
  const head = (lines.shift() || "").replace(/^\/addtest(@\w+)?/i, "").trim().split(/\s+/).filter(Boolean);
  const bank = bankName(head[0]);
  if (!bank) return { error: "Baza nomi noto'g'ri. Mumkin: baza, milliy, attest." };
  const bolim = head.slice(1).join(" ").trim() || "Umumiy";

  const q = []; const options = []; let ansRaw = null; let izoh = []; let mode = "q";
  for (const line of lines) {
    if (!line) continue;
    const ans = line.match(/^(javob|to['ʻ’`]?g['ʻ’`]?ri javob|answer)\s*[:\-]\s*(.+)$/i);
    const exp = line.match(/^(izoh|tushuntirish|explanation)\s*[:\-]\s*(.*)$/i);
    if (ans) { ansRaw = ans[2].trim(); mode = "a"; continue; }
    if (exp) { izoh.push(exp[2].trim()); mode = "e"; continue; }
    const opt = line.match(OPT_RE);
    if (opt && mode !== "e") { options.push(opt[2].trim()); mode = "o"; continue; }
    if (mode === "q") q.push(line);
    else if (mode === "e") izoh.push(line);
    else if (mode === "o" && options.length) options[options.length - 1] += " " + line;
  }
  const question = q.join(" ").trim();
  if (!question) return { error: "Savol matni topilmadi." };
  const max = BANKS[bank].flag ? 6 : 4;
  if (options.length < 2) return { error: "Kamida 2 ta variant kerak (A) ..., B) ...)." };
  if (options.length > max) return { error: `Bu bazada ${max} tadan ko'p variant bo'lmaydi.` };
  if (!ansRaw) return { error: "«Javob: B» qatori topilmadi." };
  let idx = -1;
  const a = ansRaw.trim();
  if (/^[A-Fa-f]$/.test(a)) idx = a.toUpperCase().charCodeAt(0) - 65;
  else if (/^\d$/.test(a)) idx = Number(a) - 1;
  if (idx < 0 || idx >= options.length) return { error: `Javob «${a}» variantlar oralig'ida emas.` };
  return {
    bank,
    raw: { question, options, correct_option_id: idx, explanation: izoh.join(" ").trim(), bolim },
  };
}

export const ADDTEST_HELP =
  "➕ <b>Bitta savol qo'shish</b>\n\n<pre>/addtest milliy Fonetika\nQaysi so'zda ... ?\nA) birinchi\nB) ikkinchi\nC) uchinchi\nD) to'rtinchi\nJavob: B\nIzoh: ixtiyoriy izoh</pre>\n" +
  `Bazalar: ${NAMES}. Bo'lim nomi ixtiyoriy.`;

export async function addTest(ctx, chatId, text) {
  const p = parseAddTest(text);
  if (p.error) return ctx.tg.sendHtml(chatId, `❌ ${esc(p.error)}\n\n${ADDTEST_HELP}`);
  const { rows } = normalizeList([p.raw], p.bank);
  if (!rows.length) return ctx.tg.sendHtml(chatId, `❌ Savol yaroqsiz.\n\n${ADDTEST_HELP}`);
  const r = await insertRows(ctx.db, p.bank, rows, 0);
  await refreshBanks(ctx.db, true);
  await ctx.tg.sendHtml(
    chatId,
    r.added
      ? `✅ Qo'shildi: <b>${BANKS[p.bank].label}</b> · bo'lim: <b>${esc(p.raw.bolim)}</b>\nJavob: <b>${String.fromCharCode(65 + p.raw.correct_option_id)}</b>`
      : "ℹ️ Bunday savol (variantlari bilan) bazada allaqachon bor."
  );
}

/** /testlar — har bir baza bo'yicha: fayldagi, D1 dagi va botda ishlayotgan jami savollar. */
export async function showBankStats(ctx, chatId) {
  await refreshBanks(ctx.db, true);
  const ex = extraCounts();
  const lines = [];
  for (const [name, b] of Object.entries(BANKS)) {
    const inFile = normalizeList(b.base(), name).rows.length;
    const inD1 = await countRows(ctx.db, name);
    lines.push(`${b.label} (<code>${name}</code>): faylda <b>${inFile}</b> · D1 da <b>${inD1}</b> (botga yuklangan: ${ex[name]})`);
  }
  await ctx.tg.sendHtml(
    chatId,
    "🗄 <b>Savollar ombori</b>\n\n" + lines.join("\n") +
    "\n\nBotda ishlayotgan jami son takrorlarsiz hisoblanadi (<code>/admin</code> panelida ko'rinadi).\n" +
    "Buyruqlar: /import · /addtest · /reload"
  );
}

/** /reload — D1 dagi savollarni to'liq qayta yuklaydi (Console orqali tahrirlash/o'chirishdan keyin). */
export async function reloadBanks(ctx, chatId) {
  await bumpBankVersion(ctx.db);
  await refreshBanks(ctx.db, true);
  const ex = extraCounts();
  await ctx.tg.sendHtml(
    chatId,
    `🔄 Qayta yuklandi. D1 dan: asosiy <b>${ex.baza}</b> · milliy <b>${ex.milliy}</b> · attest <b>${ex.attest}</b>.\nBoshqa nusxalar 1 daqiqa ichida yangilanadi.`
  );
}
