// 📚 Online dars: bo'limlar → darslar → sahifalab o'qish. Materiallar src/data/darslar.json dan olinadi (offline ishlaydi).
import { LESSONS } from "../content_data.js";
import { esc, card, splitSource } from "../textfmt.js";
import { btn } from "../keyboards.js";
import { searchTopicQuestions } from "../bank.js";
import { startQuiz, handleCertCallback } from "./quiz.js";
import { sendAttachment } from "./attach.js";
import { MAT_SECTIONS, MAT_KEYS, MATERIAL_HELP, materialCounts, getMaterial,
  MAT_SUBS, subCounts, listSubMaterials, newestMaterials, setMaterialSub, deleteMaterial } from "../materials.js";
import { addWizardCallback } from "./material_admin.js";

const PAGE_LIMITS = [2800, 1800, 900, 400];
const FIRST_VIEW_XP = 3;

/** Matnni Telegram xabariga sig'adigan sahifalarga bo'ladi (escape'dan keyin ham 3600 belgidan oshmaydi). */
export function lessonPages(text) {
  for (const limit of PAGE_LIMITS) {
    const chunks = splitSource(text, limit);
    if (chunks.every(c => esc(c).length <= 3600)) return chunks.length ? chunks : [""];
  }
  return splitSource(text, 200);
}

/** Eski testlar uchun saqlangan (endi menyu bo'sh bo'lsa ham bo'limlar ko'rinadi). */
export function lessonsEmptyText() {
  return card(
    "📚 Online dars",
    "Darslar bo'limi",
    "Darslar tez orada joylanadi. Hozircha <b>🎯 Testlar</b>, <b>🏆 Musobaqa</b> va <b>🎓 Milliy sertifikat</b> bo'limlaridan foydalaning."
  );
}

export async function openLessonsMenu(ctx, chatId, uid, editMid = null) {
  const counts = await materialCounts(ctx.db);
  const seen = await ctx.db.lessonsViewed(uid);
  const kb = MAT_KEYS.map(k => [btn(`${MAT_SECTIONS[k].emoji} ${MAT_SECTIONS[k].nom} (${counts[k]})`, `ds:m:${k}:0`)]);
  LESSONS.forEach((b, bi) => {
    const done = b.darslar.filter(d => seen.has(d.key)).length;
    kb.push([btn(`${b.emoji} ${b.nom} (${done}/${b.darslar.length})`, `ds:b:${bi}`)]);
  });
  if (ctx.isAdmin(uid)) kb.push([btn("➕ Material qo'shish", "ds:add")]);
  const matTotal = MAT_KEYS.reduce((n, k) => n + counts[k], 0);
  const lessonTotal = LESSONS.reduce((n, b) => n + b.darslar.length, 0);
  const done = LESSONS.reduce((n, b) => n + b.darslar.filter(d => seen.has(d.key)).length, 0);
  const sub = lessonTotal ? `${matTotal} ta material · ${lessonTotal} ta dars · ko'rilgan: ${done}` : `${matTotal} ta material`;
  const txt = card(
    "📚 Online dars",
    sub,
    "Bo'limni tanlang. Materiallar bot ichida o'qiladi, fayllar shu yerning o'zida yuboriladi.\n" +
    (matTotal || lessonTotal ? "" : "<i>Materiallar tez orada joylanadi. Hozircha 🎯 Testlar va 🏆 Musobaqa bo'limlaridan foydalaning.</i>")
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, { inline_keyboard: kb });
  else await ctx.tg.sendHtml(chatId, txt, { inline_keyboard: kb });
}

const MAT_PAGE = 10;
const TYPE_ICON = { document: "📄", photo: "🖼", video: "🎬", audio: "🎧", voice: "🎙" };

const matButtons = (rows, seen) => rows.map(r => {
  const icon = r.fayl_turi ? TYPE_ICON[r.fayl_turi] || "📎" : r.havola ? "🔗" : seen.has(`mat/${r.id}`) ? "✅" : "▫️";
  return [btn(`${icon} ${r.nom}`.slice(0, 60), `ds:mi:${r.id}:0`)];
});

/** Bo'lim: ichki bo'limlar ro'yxati. */
async function openMatSection(ctx, chatId, uid, key, mid) {
  const sec = MAT_SECTIONS[key];
  if (!sec) return openLessonsMenu(ctx, chatId, uid, mid);
  const counts = await subCounts(ctx.db, key);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const kb = Object.entries(MAT_SUBS[key]).map(([k, s]) => [btn(`${s.emoji} ${s.nom} (${counts[k]})`, `ds:s:${key}:${k}:0`)]);
  if (total) kb.push([btn("🆕 Yangi qo'shilganlar", `ds:n:${key}`)]);
  kb.push([btn(`🎯 ${sec.nom} testi`, `ds:mt:${key}`)]);
  kb.push([btn("🔙 Bo'limlar", "ds:menu")]);
  await ctx.tg.editHtml(chatId, mid, card(`${sec.emoji} ${sec.nom}`, `${total} ta material`, "Yo'nalishni tanlang:"), { inline_keyboard: kb });
}

async function openMatSub(ctx, chatId, uid, key, sub, page, mid) {
  const sec = MAT_SECTIONS[key];
  const s = sec && MAT_SUBS[key][sub];
  if (!s) return openLessonsMenu(ctx, chatId, uid, mid);
  const total = (await subCounts(ctx.db, key))[sub];
  const pages = Math.max(1, Math.ceil(total / MAT_PAGE));
  const pg = Math.max(0, Math.min(pages - 1, page));
  const kb = matButtons(await listSubMaterials(ctx.db, key, sub, pg * MAT_PAGE, MAT_PAGE), await ctx.db.lessonsViewed(uid));
  const nav = [];
  if (pg > 0) nav.push(btn("⬅️", `ds:s:${key}:${sub}:${pg - 1}`));
  if (pg + 1 < pages) nav.push(btn("➡️", `ds:s:${key}:${sub}:${pg + 1}`));
  if (nav.length) kb.push(nav);
  kb.push([btn(`🎯 ${sec.nom} testi`, `ds:mt:${key}`)]);
  kb.push([btn("🔙 Orqaga", `ds:m:${key}:0`), btn("📚 Bo'limlar", "ds:menu")]);
  const body = total
    ? `Mavzuni tanlang:${pages > 1 ? ` <i>(sahifa ${pg + 1}/${pages})</i>` : ""}`
    : "Bu yo'nalishga materiallar tez orada joylanadi.";
  await ctx.tg.editHtml(chatId, mid, card(`${s.emoji} ${s.nom}`, `${sec.nom} · ${total} ta material`, body), { inline_keyboard: kb });
}

async function openNewest(ctx, chatId, uid, key, mid) {
  const sec = MAT_SECTIONS[key];
  if (!sec) return openLessonsMenu(ctx, chatId, uid, mid);
  const kb = matButtons(await newestMaterials(ctx.db, key, MAT_PAGE), await ctx.db.lessonsViewed(uid));
  kb.push([btn("🔙 Orqaga", `ds:m:${key}:0`)]);
  await ctx.tg.editHtml(chatId, mid, card("🆕 Yangi qo'shilganlar", sec.nom, "Eng so'nggi materiallar:"), { inline_keyboard: kb });
}

async function openMaterial(ctx, chatId, uid, id, page, mid) {
  const m = await getMaterial(ctx.db, id);
  const sec = m && MAT_SECTIONS[m.bolim];
  if (!m || !sec) return openLessonsMenu(ctx, chatId, uid, mid);
  const pages = m.matn ? lessonPages(m.matn) : [""];
  const pg = Math.max(0, Math.min(pages.length - 1, page));
  let xpLine = "";
  if (pg === 0 && await ctx.db.markLessonViewed(uid, `mat/${m.id}`)) {
    await ctx.db.addPoints(uid, FIRST_VIEW_XP);
    xpLine = `\n\n<i>✨ Yangi material ochildi: +${FIRST_VIEW_XP} XP</i>`;
  }
  const fallback = m.fayl ? "<i>Material fayl ko'rinishida — pastdagi tugmani bosing.</i>" : "<i>Material havola ko'rinishida — pastdagi tugmani bosing.</i>";
  const body = (pages[pg] ? esc(pages[pg]) : fallback) + xpLine;
  const txt = card(`${sec.emoji} ${esc(m.nom)}`, `${sec.nom}${pages.length > 1 ? ` · sahifa ${pg + 1}/${pages.length}` : ""}`, body);
  const kb = [];
  const nav = [];
  if (pg > 0) nav.push(btn("⬅️ Oldingi", `ds:mi:${m.id}:${pg - 1}`));
  if (pg + 1 < pages.length) nav.push(btn("Keyingi ➡️", `ds:mi:${m.id}:${pg + 1}`));
  if (nav.length) kb.push(nav);
  if (m.fayl) kb.push([btn(`${TYPE_ICON[m.fayl_turi] || "📎"} Faylni olish`, `ds:mf:${m.id}`)]);
  if (m.havola) kb.push([{ text: "🔗 Havolani ochish", url: m.havola }]);
  kb.push([btn(`🎯 ${sec.nom} testi`, `ds:mt:${m.bolim}`)]);
  if (ctx.isAdmin(uid)) kb.push([btn("↔️ Bo'limini o'zgartirish", `ds:mv:${m.id}`), btn("🗑 O'chirish", `ds:md:${m.id}`)]);
  const sub = MAT_SUBS[m.bolim][m.ichki] ? `ds:s:${m.bolim}:${m.ichki}:0` : `ds:m:${m.bolim}:0`;
  kb.push([btn("📂 Mavzular", sub), btn("🔙 Bo'limlar", "ds:menu")]);
  await ctx.tg.editHtml(chatId, mid, txt, { inline_keyboard: kb });
}

async function openSection(ctx, chatId, uid, bi, mid) {
  const b = LESSONS[bi];
  if (!b) return openLessonsMenu(ctx, chatId, uid, mid);
  const seen = await ctx.db.lessonsViewed(uid);
  const kb = b.darslar.map((d, di) => [btn(`${seen.has(d.key) ? "✅" : "▫️"} ${d.nom}`.slice(0, 60), `ds:l:${bi}:${di}:0`)]);
  kb.push([btn("🔙 Mavzular", "ds:menu")]);
  const txt = card(`${b.emoji} ${esc(b.nom)}`, `${b.darslar.length} ta dars`, b.darslar.length ? "Darsni tanlang:" : "Bu bo'limda darslar tez orada joylanadi.");
  await ctx.tg.editHtml(chatId, mid, txt, { inline_keyboard: kb });
}

async function openLesson(ctx, chatId, uid, bi, di, page, mid) {
  const b = LESSONS[bi];
  const d = b?.darslar[di];
  if (!d) return openLessonsMenu(ctx, chatId, uid, mid);

  const pages = d.matn ? lessonPages(d.matn) : [""];
  const pg = Math.max(0, Math.min(pages.length - 1, page));

  let xpLine = "";
  if (pg === 0 && await ctx.db.markLessonViewed(uid, d.key)) {
    await ctx.db.addPoints(uid, FIRST_VIEW_XP);
    xpLine = `\n\n<i>✨ Yangi dars ochildi: +${FIRST_VIEW_XP} XP</i>`;
  }

  const body = (pages[pg] ? esc(pages[pg]) : "<i>Bu dars ilova (fayl/havola) ko'rinishida.</i>") + xpLine;
  const txt = card(`${b.emoji} ${esc(d.nom)}`, `${esc(b.nom)} · sahifa ${pg + 1}/${pages.length}`, body);

  const nav = [];
  if (pg > 0) nav.push(btn("⬅️ Oldingi", `ds:l:${bi}:${di}:${pg - 1}`));
  if (pg + 1 < pages.length) nav.push(btn("Keyingi ➡️", `ds:l:${bi}:${di}:${pg + 1}`));
  const kb = [];
  if (nav.length) kb.push(nav);
  if (pg + 1 >= pages.length) {
    if (d.havola) kb.push([{ text: "🔗 Qo'shimcha havola", url: d.havola }]);
    if (d.fayl) kb.push([btn("📎 Faylni olish", `ds:f:${bi}:${di}`)]);
    if (d.test_bolim) kb.push([btn("🎯 Shu mavzuda test", `ds:t:${bi}:${di}`)]);
    const lessonNav = [];
    if (di > 0) lessonNav.push(btn("⏮ Oldingi dars", `ds:l:${bi}:${di - 1}:0`));
    if (di + 1 < b.darslar.length) lessonNav.push(btn("Keyingi dars ⏭", `ds:l:${bi}:${di + 1}:0`));
    if (lessonNav.length) kb.push(lessonNav);
  }
  kb.push([btn("📂 Darslar ro'yxati", `ds:b:${bi}`), btn("🔙 Mavzular", "ds:menu")]);
  await ctx.tg.editHtml(chatId, mid, txt, { inline_keyboard: kb });
}

export async function handleLessonCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const p = data.split(":");

  if (p[1] === "add") { await addWizardCallback(ctx, cq, p); return true; }
  // Boshqa bo'limga o'tilsa, boshlangan qo'shish bekor bo'ladi
  if (ctx.isAdmin(uid) && (await ctx.db.getState(uid, 1800))?.action?.startsWith("adm_mat_")) await ctx.db.clearState(uid);
  if (p[1] === "menu") { await openLessonsMenu(ctx, chatId, uid, mid); return true; }
  if (p[1] === "m") { await openMatSection(ctx, chatId, uid, p[2], mid); return true; }
  if (p[1] === "s") { await openMatSub(ctx, chatId, uid, p[2], p[3], Number(p[4] || 0), mid); return true; }
  if (p[1] === "n") { await openNewest(ctx, chatId, uid, p[2], mid); return true; }
  if (["mv", "ms", "md", "mdy"].includes(p[1])) {
    if (!ctx.isAdmin(uid)) return true;
    const m = await getMaterial(ctx.db, Number(p[2]));
    if (!m || !MAT_SECTIONS[m.bolim]) { await openLessonsMenu(ctx, chatId, uid, mid); return true; }
    if (p[1] === "ms" && MAT_SUBS[m.bolim][p[3]]) {
      await setMaterialSub(ctx.db, m.id, p[3]);
      await openMaterial(ctx, chatId, uid, m.id, 0, mid);
    } else if (p[1] === "mv") {
      const kb = Object.entries(MAT_SUBS[m.bolim]).map(([k, s]) => [btn(`${k === m.ichki ? "✅ " : ""}${s.nom}`, `ds:ms:${m.id}:${k}`)]);
      kb.push([btn("🔙 Orqaga", `ds:mi:${m.id}:0`)]);
      await ctx.tg.editHtml(chatId, mid, card("↔️ Bo'limini tanlang", esc(m.nom), "Material qaysi yo'nalishga tegishli?"), { inline_keyboard: kb });
    } else if (p[1] === "md") {
      await ctx.tg.editHtml(chatId, mid, card("🗑 O'chirilsinmi?", esc(m.nom), "Bu amalni qaytarib bo'lmaydi."),
        { inline_keyboard: [[btn("🗑 Ha, o'chirish", `ds:mdy:${m.id}`), btn("↩️ Yo'q", `ds:mi:${m.id}:0`)]] });
    } else if (p[1] === "mdy") {
      await deleteMaterial(ctx.db, m.id);
      await openMatSection(ctx, chatId, uid, m.bolim, mid);
    }
    return true;
  }
  if (p[1] === "mi") { await openMaterial(ctx, chatId, uid, Number(p[2]), Number(p[3] || 0), mid); return true; }
  if (p[1] === "mf") {
    const m = await getMaterial(ctx.db, Number(p[2]));
    if (m?.fayl && !await sendAttachment(ctx, chatId, m.fayl, m.nom, m.fayl_turi || "document")) {
      await ctx.tg.sendHtml(chatId, "⚠️ Faylni yuborib bo'lmadi. Keyinroq urinib ko'ring.");
    }
    return true;
  }
  if (p[1] === "mt") {
    const sec = MAT_SECTIONS[p[2]];
    if (sec) await handleCertCallback(ctx, cq, sec.test);
    return true;
  }
  if (p[1] === "mh") {
    if (ctx.isAdmin(uid)) await ctx.tg.sendHtml(chatId, MATERIAL_HELP);
    return true;
  }
  if (p[1] === "b") { await openSection(ctx, chatId, uid, Number(p[2]), mid); return true; }
  if (p[1] === "l") { await openLesson(ctx, chatId, uid, Number(p[2]), Number(p[3]), Number(p[4] || 0), mid); return true; }
  if (p[1] === "f") {
    const d = LESSONS[Number(p[2])]?.darslar[Number(p[3])];
    if (d?.fayl && !await sendAttachment(ctx, chatId, d.fayl, d.nom)) {
      await ctx.tg.sendHtml(chatId, "⚠️ Faylni yuborib bo'lmadi. Keyinroq urinib ko'ring.");
    }
    return true;
  }
  if (p[1] === "t") {
    const d = LESSONS[Number(p[2])]?.darslar[Number(p[3])];
    if (!d || !d.test_bolim) return true;
    const { questions, matchedLabel, exactCount } = searchTopicQuestions(d.test_bolim, 10);
    if (!exactCount) {
      await ctx.tg.sendHtml(chatId, "⚠️ Bu mavzu bo'yicha bazada savollar hali yo'q.");
      return true;
    }
    await startQuiz(ctx, chatId, cq.from, questions, "lesson", `Dars testi · ${matchedLabel || d.test_bolim}`, "q_quick");
    return true;
  }
  return false;
}
