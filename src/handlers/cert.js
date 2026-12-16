// 🎓 Milliy sertifikat: esse tekshirish (offline, qoidalar asosida), esse mavzulari va namunalari,
// hamda siz joylaydigan materiallar bazasi (src/data/sertifikat.json).
import ESSAYS from "../data/essays.json";
import { MATERIALS } from "../content_data.js";
import { tashkentDate } from "../config.js";
import { esc, card } from "../textfmt.js";
import { btn, essayMenu } from "../keyboards.js";
import { spellingAudit, essayStats } from "../lang.js";
import { sendAttachment } from "./attach.js";

const ESSAY_RUBRIC_TEXT =
  "<b>📋 Milliy sertifikat esse baholash mezonlari (jami 24 ball):</b>\n\n" +
  "1. <b>Mavzuga muvofiqlik va mazmun (0–6 ball)</b> — tezisning aniqligi, dalillar asosliligi\n" +
  "2. <b>Tuzilish va mantiqiy izchillik (0–6 ball)</b> — kirish, asosiy qism (2–3 abzats), xulosa\n" +
  "3. <b>Leksik boylik va uslubiy aniqlik (0–6 ball)</b> — adabiy til me'yori, takrorlardan xolilik\n" +
  "4. <b>Imlo, punktuatsiya va grammatika (0–6 ball)</b> — rasmiy imlo qoidalariga rioya";

export const ESSAY_TOPICS = [
  ["Axborot asrida kitobxonlik madaniyatining o'rni", "Tezis: raqamli texnologiyalar mutolaani siqib chiqaradimi yoki yangi imkoniyat ochadimi?"],
  ["Ona tili — millat ma'naviyati va o'zligining tayanchi", "Tezis: globalizatsiya sharoitida sof adabiy til me'yorlarini saqlash mas'uliyati."],
  ["Texnologiya va inson ijodkorligi", "Tezis: texnologiya vosita sifatida foydali, ammo badiiy tafakkur insonga xos."],
  ["Yoshlar tarbiyasida oila va maktab hamkorligi", "Tezis: ta'lim va tarbiya uyg'unligi barkamol shaxs shakllanishining asosiy omili."],
  ["Ekologik muammolar: tabiatga munosabat — kelajakka munosabat", "Tezis: suv va tabiiy resurslarni asrash har bir fuqaroning burchi."],
  ["Badiiy adabiyotning inson ruhiy kamolotidagi ahamiyati", "Tezis: mumtoz va zamonaviy asarlar orqali axloqiy qadriyatlarni anglash."],
  ["Muvaffaqiyat siri: iste'dodmi yoki tinimsiz mehnat?", "Tezis: tug'ma qobiliyat mehnat va intizom bilan birlashgandagina samara beradi."],
  ["Ijtimoiy tarmoqlar: muloqot ko'prigimi yoki vaqt kushandasi?", "Tezis: virtual muloqotning foydali jihatlari va me'yordan oshish xavfi."],
  ["Zamonaviy kasblar va xorijiy tillarni o'rganish zarurati", "Tezis: ko'p tillilik raqobatbardosh mutaxassis bo'lish garovi, biroq ona tili poydevordir."],
  ["Tarixiy xotirasiz kelajak yo'q", "Tezis: ajdodlar merosini o'rganish bugungi taraqqiyot uchun saboq va ilhom manbai."],
];

const SAMPLES_PER_PAGE = 8;
const ESSAY_XP = 15;
const ESSAY_XP_DAILY_CAP = 3; // bir kunda XP beriladigan tekshiruvlar soni (XP "fermasi"ning oldini oladi)

// ===== Milliy sertifikat bosh menyusi matni (tugmalar keyboards.certMenu da) =====
export function certMenuText(totalQuestions, milliyQuestions = 0, attestQuestions = 0) {
  return card(
    "🎓 Milliy sertifikat, BMB va Attestatsiya",
    `Savollar bazasi: ${totalQuestions} ta` + (milliyQuestions ? ` · Milliy sertifikat bazasi: ${milliyQuestions} ta` : "") + (attestQuestions ? ` · Attestatsiya bazasi: ${attestQuestions} ta` : "") + " · hammasi offline",
    "• <b>BMB 30 talik blok</b> — 1.1 / 2.1 / 3.1 ballik mezon (63.0 ball)\n" +
    "• <b>Attestatsiya testi</b> — " + (attestQuestions ? "alohida baza, 40 savol (yoki son/bo'lim tanlang), toifa darajasi tahlili" : "40 savol, toifa darajasi tahlili") + "\n" +
    "• <b>Milliy sertifikat testi</b> — alohida baza, savollar sonini o'zingiz tanlaysiz\n" +
    "• <b>Til me'yorlari</b> va <b>Adabiyot</b> — mavzuli mashq\n" +
    "• <b>✍️ Esse tekshirish</b> — hajm, tuzilish, imlo, takrorlar\n" +
    "• <b>📂 Materiallar</b> — qoidalar, namunalar va manbalar"
  );
}

// ===== Esse =====
export async function openEssayMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "✍️ Esse tekshirish",
    "Texnik va imloviy tahlil · 24 ballik mezon · namunalar",
    "• <b>Esse tekshirish</b> — hajm, abzats tuzilishi, takrorlar va imlo xatolarini ko'rsatadi\n" +
    "• <b>Mavzu tanlash</b> — imtihon darajasidagi mavzular\n" +
    "• <b>Namuna esselar</b> — tayyor namunalar\n" +
    "• <b>24 ballik mezonlar</b> — baholash tartibi\n\n" +
    "<i>Bu tahlil ball qo'ymaydi: mazmun va mantiq bahosini ustozingiz yoki mezon asosida o'zingiz belgilang.</i>"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, essayMenu());
  else await ctx.tg.sendHtml(chatId, txt, essayMenu());
}

function samplesKb(page) {
  const start = page * SAMPLES_PER_PAGE;
  const rows = ESSAYS.slice(start, start + SAMPLES_PER_PAGE).map((s, i) => [btn(`${start + i + 1}. ${String(s.title || "").slice(0, 38)}`, `essay:sample:${start + i}`)]);
  const nav = [];
  if (page > 0) nav.push(btn("⬅️", `essay:samples:${page - 1}`));
  if (start + SAMPLES_PER_PAGE < ESSAYS.length) nav.push(btn("➡️", `essay:samples:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push([btn("🔙 Orqaga", "essay:menu")]);
  return { inline_keyboard: rows };
}

export async function handleEssayCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const parts = data.split(":");
  const sub = parts[1];

  if (sub === "menu") { await openEssayMenu(ctx, chatId, mid); return true; }
  if (sub === "rubric") { await ctx.tg.editHtml(chatId, mid, ESSAY_RUBRIC_TEXT, essayMenu()); return true; }
  if (sub === "send") {
    await ctx.db.setState(uid, "await_essay", {});
    await ctx.tg.sendHtml(
      chatId,
      "✍️ <b>Esse matnini yuboring</b> (kamida 40 belgi). Hajm, abzatslar, takrorlar va imlo bo'yicha tekshirib beraman.\n<i>Bekor qilish: /start</i>"
    );
    return true;
  }
  if (sub === "topic") {
    const shuffled = ESSAY_TOPICS.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    const body = shuffled.map((t, i) => `<b>${i + 1}. ${esc(t[0])}</b>\n<i>${esc(t[1])}</i>`).join("\n\n");
    await ctx.tg.sendHtml(chatId, card("🎲 Milliy sertifikat esse mavzulari", "5 ta mavzu va tezis yo'nalishi", body), essayMenu());
    return true;
  }
  if (sub === "samples") {
    if (!ESSAYS.length) {
      await ctx.tg.editHtml(chatId, mid, "📖 Namuna esselar tez orada joylanadi.", essayMenu());
      return true;
    }
    const page = Math.max(0, Math.min(Math.ceil(ESSAYS.length / SAMPLES_PER_PAGE) - 1, Number(parts[2] || 0)));
    await ctx.tg.editHtml(chatId, mid, `📖 <b>Namuna esselardan birini tanlang</b> (${ESSAYS.length} ta):`, samplesKb(page));
    return true;
  }
  if (sub === "sample") {
    const item = ESSAYS[Number(parts[2])];
    if (!item) return true;
    const body = `<b>${esc(item.title)}</b>\n` + (item.topic ? `<i>${esc(item.topic)}</i>\n` : "") + `\n${esc(item.text)}`;
    await ctx.tg.sendLong(chatId, body, samplesKb(0), true);
    return true;
  }
  return false;
}

/** Esse tahlili hisoboti (HTML). Sof funksiya — testlanadi. */
export function buildEssayReport(text) {
  const st = essayStats(text);
  const { notes } = spellingAudit(text);

  let lengthNote;
  if (st.words < 150) lengthNote = `⚠️ Hajm kam (${st.words} so'z) — imtihonda odatda 200–250 so'z tavsiya etiladi.`;
  else if (st.words <= 350) lengthNote = `✅ Hajm me'yorida (${st.words} so'z).`;
  else lengthNote = `ℹ️ Hajm katta (${st.words} so'z) — vaqtni tejash uchun 250–300 so'z atrofida saqlang.`;

  const structNote = st.paragraphs >= 3
    ? `✅ Abzatslar: ${st.paragraphs} ta (kirish, asosiy qism, xulosa ajratilgan).`
    : `⚠️ Abzatslar kam (${st.paragraphs} ta). Kirish, 2 ta asosiy fikr va xulosani alohida abzatslarga bo'ling.`;

  const flags = [];
  if (st.avgSentence > 22) flags.push(`⚠️ Gaplar uzun (o'rtacha ${st.avgSentence} so'z). Murakkab gaplarni bo'lib yozish o'qilishni yaxshilaydi.`);
  else flags.push(`✅ Gap uzunligi me'yorda (o'rtacha ${st.avgSentence} so'z).`);
  if (st.longSentences) flags.push(`⚠️ 30 so'zdan uzun gaplar: ${st.longSentences} ta.`);
  if (st.noCapital) flags.push(`⚠️ Bosh harfsiz boshlangan gaplar: ${st.noCapital} ta.`);
  if (!st.endsOk) flags.push("⚠️ Matn tinish belgisi bilan tugamagan.");
  if (st.repeated.length) {
    flags.push(`⚠️ Ko'p takrorlangan so'zlar: ${st.repeated.map(([w, n]) => `<b>${esc(w)}</b> (${n} marta)`).join(", ")} — sinonimlar qo'llang.`);
  }
  if (st.lexical < 45 && st.words >= 100) flags.push(`⚠️ Leksik xilma-xillik past (${st.lexical}%).`);
  else flags.push(`📊 Leksik xilma-xillik: <b>${st.lexical}%</b> (${st.unique} ta noyob so'z).`);

  const spell = notes.length
    ? `\n\n<b>🔎 Imlo va tinish belgilari:</b>\n${notes.join("\n")}`
    : "\n\n✅ <b>Imlo:</b> asosiy h/x, apostrof va tinish belgilari qoidalarida xato topilmadi.";

  return { st, html: `${lengthNote}\n${structNote}\n${flags.join("\n")}${spell}` };
}

export async function runEssayReview(ctx, chatId, uid, text, photoFileId = null) {
  if (photoFileId && !text) {
    await ctx.tg.sendHtml(chatId, "⚠️ Rasm o'qilmaydi. Iltimos, esse matnini matn ko'rinishida yuboring.");
    return;
  }
  const { st, html } = buildEssayReport(text);

  // XP kuniga cheklangan miqdorda beriladi
  const dayKey = `essay_day:${uid}:${tashkentDate()}`;
  const todayCnt = await ctx.db.kvIncr(dayKey, 1);
  let xpLine = "";
  if (todayCnt <= ESSAY_XP_DAILY_CAP) {
    await ctx.db.addPoints(uid, ESSAY_XP);
    xpLine = `\n\n<i>✨ +${ESSAY_XP} XP qo'shildi!</i>`;
    const cnt = await ctx.db.kvIncr(`essay_cnt:${uid}`, 1);
    if (cnt >= 3 && await ctx.db.awardBadge(uid, "essay_pro")) {
      await ctx.tg.sendHtml(chatId, "🏅 Yangi yutuq: <b>✍️ Esse ustasi</b>!");
    }
  } else {
    xpLine = "\n\n<i>Bugungi XP limiti to'ldi (kuniga 3 ta tekshiruv uchun), tahlil esa cheklovsiz.</i>";
  }

  const report = card(
    "✍️ Esse tahlili",
    `${st.words} so'z · ${st.sentences} gap · ${st.paragraphs} abzats`,
    html + xpLine
  );
  await ctx.tg.sendHtml(chatId, report, essayMenu());
}

// ===== Materiallar (siz joylaydigan baza) =====
export async function openMaterials(ctx, chatId, editMid = null) {
  if (!MATERIALS.length) {
    const txt = card(
      "📂 Milliy sertifikat materiallari",
      "Qoidalar · namunalar · manbalar",
      "Materiallar tez orada joylanadi. Shu orada <b>✍️ Esse tekshirish</b> va test bo'limlaridan foydalaning."
    );
    const kb = { inline_keyboard: [[btn("📚 Online dars materiallari", "ds:m:milliy:0")], [btn("🔙 Sertifikat", "cert:back")]] };
    if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, kb);
    else await ctx.tg.sendHtml(chatId, txt, kb);
    return;
  }
  const kb = MATERIALS.map((g, gi) => [btn(`📁 ${g.nom} (${g.items.length})`, `cert:rs:${gi}`)]);
  kb.push([btn("📚 Online dars materiallari", "ds:m:milliy:0")]);
  kb.push([btn("🔙 Sertifikat", "cert:back")]);
  const txt = card("📂 Milliy sertifikat materiallari", "Bo'limni tanlang", "Barcha materiallar bot ichida — internetsiz manbalarsiz ham ochiladi.");
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, { inline_keyboard: kb });
  else await ctx.tg.sendHtml(chatId, txt, { inline_keyboard: kb });
}

/** cert:res | cert:rs:<gi> | cert:ri:<gi>:<mi> — materiallar. Boshqa cert:* tugmalari uchun false qaytaradi. */
export async function handleMaterialCallback(ctx, cq, data) {
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const p = data.split(":");

  if (p[1] === "res") { await openMaterials(ctx, chatId, mid); return true; }
  if (p[1] === "rs") {
    const g = MATERIALS[Number(p[2])];
    if (!g) return openMaterials(ctx, chatId, mid).then(() => true);
    const kb = g.items.map((it, mi) => [btn(it.nom.slice(0, 58), `cert:ri:${p[2]}:${mi}`)]);
    kb.push([btn("🔙 Bo'limlar", "cert:res")]);
    await ctx.tg.editHtml(chatId, mid, card(`📁 ${esc(g.nom)}`, `${g.items.length} ta material`, "Materialni tanlang:"), { inline_keyboard: kb });
    return true;
  }
  if (p[1] === "ri") {
    const g = MATERIALS[Number(p[2])];
    const it = g?.items[Number(p[3])];
    if (!it) return true;
    const kb = [];
    if (it.havola) kb.push([{ text: "🔗 Havolani ochish", url: it.havola }]);
    if (it.test_bolim) kb.push([btn("🎯 Shu mavzuda test", `cert:rt:${p[2]}:${p[3]}`)]);
    kb.push([btn("🔙 Ro'yxat", `cert:rs:${p[2]}`)]);
    if (it.matn) await ctx.tg.sendLong(chatId, `<b>${esc(it.nom)}</b>\n\n${esc(it.matn)}`, { inline_keyboard: kb }, true);
    else await ctx.tg.sendHtml(chatId, `<b>${esc(it.nom)}</b>`, { inline_keyboard: kb });
    if (it.fayl && !await sendAttachment(ctx, chatId, it.fayl, it.nom)) {
      await ctx.tg.sendHtml(chatId, "⚠️ Faylni yuborib bo'lmadi.");
    }
    return true;
  }
  return false;
}
