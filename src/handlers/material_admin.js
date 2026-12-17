// 🛠 Admin: Online dars materiallarini boshqarish — /material, /materiallar, /materialdel.
import { esc, card } from "../textfmt.js";
import { btn } from "../keyboards.js";
import {
  MAT_SECTIONS, MAT_KEYS, MATERIAL_HELP, parseMaterial, addMaterial, listSubMaterials, deleteMaterial, getMaterial, materialCounts, matSection, MAT_SUBS, matSub, setMaterialSub, classifyMaterial, fileOf,
} from "../materials.js";

const KIND = { document: "fayl", photo: "rasm", video: "video", audio: "audio", voice: "ovozli xabar" };

/** /material <bo'lim> <nom> (+ matn / fayl / havola, yoki reply qilingan xabar). */
export async function addMaterialCmd(ctx, chatId, msg) {
  const firstLine = String(msg.text || msg.caption || "").trim().split(/\r?\n/)[0];
  if (firstLine.replace(/^\/material(@\w+)?/i, "").trim() === "") return ctx.tg.sendHtml(chatId, MATERIAL_HELP);
  const { m, error } = parseMaterial(msg);
  if (error) return ctx.tg.sendHtml(chatId, `❌ ${error}\n\n${MATERIAL_HELP}`);
  const id = await addMaterial(ctx.db, m);
  const sec = MAT_SECTIONS[m.bolim];
  const parts = [];
  if (m.matn) parts.push(`matn (${m.matn.length} belgi)`);
  if (m.fayl) parts.push(KIND[m.fayl_turi] || "fayl");
  if (m.havola) parts.push("havola");
  await ctx.tg.sendHtml(
    chatId,
    `✅ <b>${esc(m.nom)}</b> — ${sec.emoji} ${sec.nom} bo'limiga qo'shildi (#${id}).\nYo'nalish: <b>${MAT_SUBS[m.bolim][m.ichki || classifyMaterial(m.bolim, m.nom)].nom}</b>.\nTarkibi: ${parts.join(", ")}.\nO'chirish: <code>/materialdel ${id}</code>`,
    { inline_keyboard: [[btn("👁 Ko'rish", `ds:mi:${id}:0`), btn("📚 Online dars", "ds:menu")]] }
  );
}

/** /materiallar [bo'lim] — id lari bilan ro'yxat. */
export async function listMaterialsCmd(ctx, chatId, text) {
  const only = matSection(text.split(/\s+/)[1]);
  const keys = only ? [only] : MAT_KEYS;
  const counts = await materialCounts(ctx.db);
  const out = ["📚 <b>Online dars materiallari</b>"];
  for (const k of keys) {
    const sec = MAT_SECTIONS[k];
    out.push(`\n${sec.emoji} <b>${sec.nom}</b> — ${counts[k]} ta`);
    for (const [sk, sv] of Object.entries(MAT_SUBS[k])) {
      const rows = await listSubMaterials(ctx.db, k, sk, 0, 500);
      if (!rows.length) continue;
      out.push(`<u>${sv.nom}</u> (${rows.length})`);
      for (const r of rows) out.push(`<code>${r.id}</code> · ${esc(r.nom)}`);
    }
  }
  out.push("\nKo'chirish: <code>/materialkochir ID bo'lim</code> · O'chirish: <code>/materialdel ID</code> · Qo'shish: <code>/material</code>");
  // Uzun ro'yxat bir nechta xabarga bo'linadi (hech narsa qirqilmaydi)
  let part = "";
  for (const line of out) {
    if (part && part.length + line.length > 3800) { await ctx.tg.sendHtml(chatId, part); part = ""; }
    part += (part ? "\n" : "") + line;
  }
  await ctx.tg.sendHtml(chatId, part);
}

/** /materialkochir <id> <ichki bo'lim> */
export async function moveMaterialCmd(ctx, chatId, text) {
  const [, idRaw, subRaw] = text.split(/\s+/);
  const m = Number(idRaw) ? await getMaterial(ctx.db, Number(idRaw)) : null;
  const sk = m && matSub(m.bolim, subRaw);
  if (!sk) {
    return ctx.tg.sendHtml(chatId, "Foydalanish: <code>/materialkochir 12 imlo</code>\nattest, bmba: ona, adabiyot\nmilliy: imlo, lugat, uslub, grammatika, punktuatsiya, adabiyot, esse");
  }
  await setMaterialSub(ctx.db, m.id, sk);
  await ctx.tg.sendHtml(chatId, `✅ <b>${esc(m.nom)}</b> → ${MAT_SUBS[m.bolim][sk].nom}`);
}

/** /materialdel <id> */
export async function deleteMaterialCmd(ctx, chatId, text) {
  const id = Number(text.split(/\s+/)[1]);
  if (!id) return ctx.tg.sendHtml(chatId, "Foydalanish: <code>/materialdel 12</code> (ID ni /materiallar dan oling).");
  const m = await getMaterial(ctx.db, id);
  if (!m) return ctx.tg.sendHtml(chatId, `❌ #${id} raqamli material topilmadi.`);
  await deleteMaterial(ctx.db, id);
  await ctx.tg.sendHtml(chatId, `🗑 <b>${esc(m.nom)}</b> (#${id}) o'chirildi.`);
}

// ===== Tugmalar bilan qo'shish: bo'lim → ichki bo'lim → nom → matn / fayl / havola =====

const cancelRow = [btn("❌ Bekor qilish", "ds:add:x")];

/** ds:add[:bolim[:ichki]] tugmalari. */
export async function addWizardCallback(ctx, cq, parts) {
  const uid = cq.from.id;
  if (!ctx.isAdmin(uid)) return;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const [, , a, b] = parts;
  await ctx.db.clearState(uid);
  if (a === "x") return ctx.tg.editHtml(chatId, mid, "❌ Material qo'shish yakunlandi.", { inline_keyboard: [[btn("📚 Online dars", "ds:menu")]] });
  if (a === "help") return ctx.tg.sendHtml(chatId, MATERIAL_HELP);
  const sec = MAT_SECTIONS[a];
  if (!sec) {
    const kb = MAT_KEYS.map(k => [btn(`${MAT_SECTIONS[k].emoji} ${MAT_SECTIONS[k].nom}`, `ds:add:${k}`)]);
    kb.push([btn("📄 Buyruq bilan qo'shish", "ds:add:help")], cancelRow);
    return ctx.tg.editHtml(chatId, mid, card("➕ Material qo'shish", "1-qadam", "Bo'limni tanlang:"), { inline_keyboard: kb });
  }
  const s = MAT_SUBS[a][b];
  if (!s) {
    const kb = Object.entries(MAT_SUBS[a]).map(([k, v]) => [btn(`${v.emoji} ${v.nom}`, `ds:add:${a}:${k}`)]);
    kb.push([btn("🔙 Orqaga", "ds:add")], cancelRow);
    return ctx.tg.editHtml(chatId, mid, card("➕ Material qo'shish", `2-qadam · ${sec.nom}`, "Yo'nalishni tanlang:"), { inline_keyboard: kb });
  }
  await ctx.db.setState(uid, "adm_mat_name", { bolim: a, ichki: b });
  await ctx.tg.editHtml(chatId, mid, card("➕ Material qo'shish", `${sec.nom} → ${s.nom}`,
    "<b>Mavzu nomini yozing.</b>\n\nYoki darrov faylni (PDF, rasm, video, audio) yuboring — nomi izohdan yoki fayl nomidan olinadi."),
    { inline_keyboard: [cancelRow] });
}

/** adm_mat_name / adm_mat_content holatidagi admin xabari. */
export async function handleAddWizard(ctx, chatId, uid, msg, st) {
  const d = st.data;
  const file = fileOf(msg);
  const text = String(msg.text || msg.caption || "").trim();
  if (st.action === "adm_mat_name") {
    const fileName = (msg.document?.file_name || msg.audio?.file_name || msg.video?.file_name || "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/_+/g, " ").trim();
    const nom = (file ? text.split(/\r?\n/)[0] || fileName : text.replace(/\s+/g, " ")).slice(0, 120);
    if (file && nom) return saveWizard(ctx, chatId, uid, { ...d, nom, matn: "", havola: "", ...file });
    if (!file && (!nom || text.length > 120)) {
      return ctx.tg.sendHtml(chatId, "⚠️ Avval qisqa <b>mavzu nomini</b> yozing (120 belgigacha).", { inline_keyboard: [cancelRow] });
    }
    if (file) await ctx.db.setState(uid, "adm_mat_content", { ...d, ...file });
    else await ctx.db.setState(uid, "adm_mat_content", { ...d, nom });
    return ctx.tg.sendHtml(chatId, file ? "✍️ Bu fayl uchun mavzu nomini yozing."
      : `📌 <b>${esc(nom)}</b>\nEndi <b>matn, fayl yoki havola</b> yuboring.`, { inline_keyboard: [cancelRow] });
  }
  // Nomsiz fayl yuborilgan edi: endi nomi keldi
  if (!d.nom) {
    if (!text || file) return ctx.tg.sendHtml(chatId, "✍️ Mavzu nomini matn qilib yozing.", { inline_keyboard: [cancelRow] });
    return saveWizard(ctx, chatId, uid, { ...d, nom: text.replace(/\s+/g, " ").slice(0, 120), matn: "", havola: "" });
  }
  const isLink = !file && /^https?:\/\/\S+$/i.test(text);
  if (!file && !text) return ctx.tg.sendHtml(chatId, "⚠️ Matn, fayl yoki havola yuboring.", { inline_keyboard: [cancelRow] });
  return saveWizard(ctx, chatId, uid, { ...d, matn: isLink ? "" : text.slice(0, 20000), havola: isLink ? text : "", ...(file || {}) });
}

async function saveWizard(ctx, chatId, uid, m) {
  await ctx.db.clearState(uid);
  const id = await addMaterial(ctx.db, m);
  await ctx.tg.sendHtml(
    chatId,
    `✅ <b>${esc(m.nom)}</b> qo'shildi (#${id}).\n${MAT_SECTIONS[m.bolim].nom} → ${MAT_SUBS[m.bolim][m.ichki].nom}`,
    { inline_keyboard: [
      [btn("➕ Yana shu yo'nalishga", `ds:add:${m.bolim}:${m.ichki}`)],
      [btn("👁 Ko'rish", `ds:mi:${id}:0`), btn("📂 Boshqa bo'lim", "ds:add:menu")],
    ] }
  );
}
