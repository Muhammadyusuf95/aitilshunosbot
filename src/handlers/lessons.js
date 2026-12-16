// 📚 Online dars: bo'limlar → darslar → sahifalab o'qish. Materiallar src/data/darslar.json dan olinadi (offline ishlaydi).
import { LESSONS } from "../content_data.js";
import { esc, card, splitSource } from "../textfmt.js";
import { btn } from "../keyboards.js";
import { searchTopicQuestions } from "../bank.js";
import { startQuiz } from "./quiz.js";
import { sendAttachment } from "./attach.js";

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

export function lessonsEmptyText() {
  return card(
    "📚 Online dars",
    "Darslar bo'limi",
    "Darslar tez orada joylanadi. Hozircha <b>🎯 Testlar</b>, <b>🏆 Musobaqa</b> va <b>🎓 Milliy sertifikat</b> bo'limlaridan foydalaning."
  );
}

export async function openLessonsMenu(ctx, chatId, uid, editMid = null) {
  if (!LESSONS.length) {
    if (editMid) await ctx.tg.editHtml(chatId, editMid, lessonsEmptyText());
    else await ctx.tg.sendHtml(chatId, lessonsEmptyText());
    return;
  }
  const seen = await ctx.db.lessonsViewed(uid);
  const kb = LESSONS.map((b, bi) => {
    const done = b.darslar.filter(d => seen.has(d.key)).length;
    return [btn(`${b.emoji} ${b.nom} (${done}/${b.darslar.length})`, `ds:b:${bi}`)];
  });
  const total = LESSONS.reduce((n, b) => n + b.darslar.length, 0);
  const done = LESSONS.reduce((n, b) => n + b.darslar.filter(d => seen.has(d.key)).length, 0);
  const txt = card(
    "📚 Online dars",
    `${total} ta dars · ko'rilgan: ${done}`,
    "Mavzuni tanlang. Darslar bot ichida o'qiladi, har bir dars oxirida shu mavzu bo'yicha test bor.\n<i>✅ — ko'rilgan darslar</i>"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, { inline_keyboard: kb });
  else await ctx.tg.sendHtml(chatId, txt, { inline_keyboard: kb });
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

  if (p[1] === "menu") { await openLessonsMenu(ctx, chatId, uid, mid); return true; }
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
