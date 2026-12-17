// 🛠 Admin: Online dars materiallarini boshqarish — /material, /materiallar, /materialdel.
import { esc } from "../textfmt.js";
import { btn } from "../keyboards.js";
import {
  MAT_SECTIONS, MAT_KEYS, MATERIAL_HELP, parseMaterial, addMaterial, listSubMaterials, deleteMaterial, getMaterial, materialCounts, matSection, MAT_SUBS, matSub, setMaterialSub, classifyMaterial,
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
