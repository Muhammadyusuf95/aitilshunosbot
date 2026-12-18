import { dailyQuestion, totalCount, searchTopicQuestions } from "./bank.js";
import { RULES_TEXT, CATEGORY_LABEL, BLOCKED_TEXT } from "./security.js";
import { esc, card } from "./textfmt.js";
import {
  mainMenu, MENU_BUTTONS, BTN_QUIZ, BTN_CONTEST, BTN_CERT, BTN_LESSONS, BTN_DAILY, BTN_MISTAKES,
  BTN_RESEARCH, BTN_TRANSLIT, BTN_TOOLS, BTN_RATING, BTN_PROFILE, BTN_ADMIN, BTN_PARTNER,
  btn,
} from "./keyboards.js";
import { openQuizMenu, handleQuizCallback, openCertMenu, handleCertCallback, startQuiz, handleTextAnswer } from "./handlers/quiz.js";
import { openResearchMenu, handleResearchCallback, runResearch } from "./handlers/research.js";
import { handleUdkCallback, handleUdkText } from "./handlers/udk.js";
import { handleEssayCallback, runEssayReview, handleMaterialCallback } from "./handlers/cert.js";
import { openTranslitMenu, handleTranslitCallback, runTranslit, openToolsMenu, handleToolCallback, runTool } from "./handlers/tools.js";
import { openLessonsMenu, handleLessonCallback } from "./handlers/lessons.js";
import { openContestHub, startContest, handleContestCallback, handlePracticeCallback, openPracticeMenu } from "./handlers/contest.js";
import { CONTESTS } from "./contest.js";
import { showRating, showProfile, handleProfileCallback, handleClassCallback, createClassTest } from "./handlers/social.js";
import { openAdminMenu, handleAdminCallback, handleAdminState, showAdminUserCard } from "./handlers/admin.js";
import { importBundled, importFromDocument, addTest, showBankStats, reloadBanks, ADDTEST_HELP } from "./handlers/bank_admin.js";
import { addMaterialCmd, listMaterialsCmd, deleteMaterialCmd, moveMaterialCmd, handleAddWizard } from "./handlers/material_admin.js";
import { normalizeUpdate } from "./alifbo.js";
import { trackMembership, trackGroupMessage } from "./chats.js";
import { handleChatsMessage, handleChatsState } from "./handlers/chat_admin.js";
import { botOverview } from "./overview.js";
import { handleGroupQuizCmd, handleGroupCallback, handlePollAnswer } from "./handlers/group.js";
import {
  openPartnerMenu, handlePartnerCallback, handlePartnerState, handlePartnerGroupCommand,
  onPartnerMemberUpdate, handlePartnerPollAnswer, connectChat, parseChatRef,
} from "./handlers/partner.js";
import { smartSampleQuestions } from "./bank.js";
import { floodLimited } from "./guard.js";
import { publicStats, socialProofLine, fmtNum } from "./stats.js";
import { audienceKb, shareKb, deleteConfirmKb, AUDIENCES } from "./keyboards.js";
import { PRIVACY_TEXT } from "./texts.js";
import { handleInlineQuery } from "./inline.js";

const LETTER = ["A", "B", "C", "D"];

export async function handleUpdate(ctx, update) {
  normalizeUpdate(update, MENU_BUTTONS);
  if (update.my_chat_member) {
    await onMyChatMember(ctx, update.my_chat_member);
    return;
  }
  if (update.inline_query) {
    await handleInlineQuery(ctx, update.inline_query);
    return;
  }
  if (update.poll_answer) {
    if (await handlePartnerPollAnswer(ctx, update.poll_answer)) return; // hamkor guruh testi/kunlik savol
    await handlePollAnswer(ctx, update.poll_answer);
    return;
  }
  if (update.callback_query) {
    await onCallback(ctx, update.callback_query);
    return;
  }
  const msg = update.message;
  if (!msg || !msg.from) return;

  const chatType = msg.chat?.type;
  if (chatType === "group" || chatType === "supergroup") {
    const txt = msg.text || "";
    await trackGroupMessage(ctx.db, msg).catch(e => console.error("trackGroup:", e.message));
    if (/^\/quiz(?:@|\s|$)/i.test(txt)) {
      await handleGroupQuizCmd(ctx, msg);
      return;
    }
    // Hamkor guruh buyruqlari: /ulash, /test, /kunlik, /reyting
    await handlePartnerGroupCommand(ctx, msg).catch(e => ctx.reportError(e, { message: msg }));
    return;
  }
  if (chatType !== "private") return;

  await onPrivateMessage(ctx, msg);
}

async function onPrivateMessage(ctx, msg) {
  const user = msg.from;
  const uid = user.id;
  const chatId = msg.chat.id;
  const text = (msg.text || msg.caption || "").trim();

  if (floodLimited(uid) && !ctx.isAdmin(uid)) return; // tezkor spam — jim e'tiborsiz
  if (await ctx.isBlocked(uid)) {
    await ctx.tg.sendHtml(chatId, BLOCKED_TEXT);
    return;
  }

  await ctx.touchAndNotify(user, chatId);

  // Kanal/guruhlarga yuboriladigan xabar: fayl va rasm ham shu yerda ushlanadi (buyruq va menyu tugmalari bundan mustasno)
  if (ctx.isAdmin(uid) && !text.startsWith("/") && !MENU_BUTTONS.has(text)) {
    const bs = await ctx.db.getState(uid, 1800);
    if (bs?.action === "adm_bc_msg") return handleChatsMessage(ctx, chatId, uid, msg, bs);
    if (bs?.action === "adm_bc_add") return handleChatsState(ctx, chatId, uid, bs, text, msg);
    if (bs?.action?.startsWith("adm_mat_")) return handleAddWizard(ctx, chatId, uid, msg, bs);
  }

  // Buyruq yoki menyu tugmasi material qo'shishni bekor qiladi
  if (ctx.isAdmin(uid) && (text.startsWith("/") || MENU_BUTTONS.has(text))) {
    if ((await ctx.db.getState(uid, 1800))?.action?.startsWith("adm_mat_")) await ctx.db.clearState(uid);
  }

  // Maxfiylik va ma'lumotlarni boshqarish — kanalga a'zolikni talab qilmaydi
  if (/^\/(maxfiylik|privacy)(@\w+)?$/i.test(text)) {
    await ctx.tg.sendHtml(chatId, PRIVACY_TEXT, deleteConfirmKb(false));
    return;
  }
  if (/^\/(ochirish|deleteme)(@\w+)?$/i.test(text)) {
    await ctx.tg.sendHtml(
      chatId,
      "🗑 <b>Barcha ma'lumotlaringiz o'chiriladi</b>: ball, yutuqlar, reyting, xatolar banki va sinf a'zoligi.\nBu amalni qaytarib bo'lmaydi. Davom etasizmi?",
      deleteConfirmKb(true)
    );
    return;
  }

  if (text.startsWith("/start")) {
    await ctx.db.clearState(uid);
    const arg = text.split(/\s+/)[1] || "";

    if (arg.startsWith("ref_")) {
      const inviter = Number(arg.slice(4));
      if (inviter && await ctx.db.registerReferral(uid, inviter, 30)) {
        await ctx.db.awardBadge(inviter, "inviter");
        await ctx.tg.sendHtml(chatId, "🎁 Do'stingiz taklifi orqali kirdingiz — <b>+30 XP</b> bonus!");
        try { await ctx.tg.sendHtml(inviter, `🤝 Do'stingiz <b>${esc(user.first_name)}</b> botga qo'shildi! <b>+30 XP</b>!`); } catch {}
      }
    }

    if (!await ctx.ensureSub(uid, chatId, user)) return;

    if (arg.startsWith("ct_") && CONTESTS[arg.slice(3)]) {
      await startContest(ctx, chatId, user, arg.slice(3));
      return;
    }
    if (arg === "cert") {
      await openCertMenu(ctx, chatId);
      return;
    }
    if (arg === "partner") {
      await openPartnerMenu(ctx, chatId, uid);
      return;
    }
    if (arg === "lessons") {
      await openLessonsMenu(ctx, chatId, uid);
      return;
    }
    if (arg === "daily") {
      const q = dailyQuestion();
      await startQuiz(ctx, chatId, user, q ? [q] : [], "daily", "Kun savoli", "daily_start");
      return;
    }
    if (arg.startsWith("duel_")) {
      const duelId = arg.slice(5);
      const pend = await ctx.db.getPending(`duel:${duelId}`);
      if (!pend) {
        await ctx.tg.sendHtml(chatId, "⌛ Bellashuv havolasi eskirgan.");
      } else {
        await startQuiz(ctx, chatId, user, pend.payload.questions, "duel", pend.payload.title, "q_duel", 0, { duel_id: duelId });
        return;
      }
    }
    if (arg.startsWith("cls_")) {
      const code = arg.slice(4).toUpperCase();
      const cls = await ctx.db.getClass(code);
      if (cls && await ctx.db.joinClass(code, uid, ctx.displayName(user))) {
        await ctx.tg.sendHtml(chatId, `🏫 Siz <b>${esc(cls.name)}</b> sinfiga qo'shildingiz!`);
      }
    }
    if (arg.startsWith("chtest_")) {
      const tid = Number(arg.slice(7));
      const t = await ctx.db.getChannelTest(tid);
      if (t) {
        await startQuiz(ctx, chatId, user, t.questions, "channel", t.title, "q_quick", 0, { tid });
        return;
      }
    }

    await sendWelcome(ctx, chatId, user);
    return;
  }

  // Online dars materiallari (D1) — faqat admin. Matn, fayl izohi yoki reply bilan ishlaydi.
  if (ctx.isAdmin(uid)) {
    if (/^\/material(@\w+)?(\s|$)/i.test(text)) return addMaterialCmd(ctx, chatId, msg);
    if (/^\/materiallar(@\w+)?(\s|$)/i.test(text)) return listMaterialsCmd(ctx, chatId, text);
    if (/^\/materialkochir(@\w+)?(\s|$)/i.test(text)) return moveMaterialCmd(ctx, chatId, text);
    if (/^\/materialdel(@\w+)?(\s|$)/i.test(text)) return deleteMaterialCmd(ctx, chatId, text);
  }

  // Savollar ombori (D1) — faqat admin. Hujjat bilan kelgan /import (izohda) pastda, hujjat blokida ishlanadi.
  if (ctx.isAdmin(uid) && !msg.document) {
    if (/^\/import(@\w+)?(\s|$)/i.test(text)) {
      return importBundled(ctx, chatId, text.split(/\s+/)[1] || "");
    }
    if (/^\/addtest(@\w+)?(\s|$)/i.test(text)) {
      if (text.split(/\r?\n/).length < 3) return ctx.tg.sendHtml(chatId, ADDTEST_HELP);
      return addTest(ctx, chatId, text);
    }
    if (/^\/(testlar|bankstat)(@\w+)?$/i.test(text)) return showBankStats(ctx, chatId);
    if (/^\/reload(@\w+)?$/i.test(text)) return reloadBanks(ctx, chatId);
  }

  if (text === "/admin" && ctx.isAdmin(uid)) {
    await ctx.db.clearState(uid);
    await openAdminMenu(ctx, chatId);
    return;
  }

  if (ctx.isAdmin(uid) && text.startsWith("/user")) {
    const target = Number((text.split(/\s+/)[1] || "").trim());
    if (!target) {
      await ctx.tg.sendHtml(chatId, "Foydalanish: <code>/user USER_ID</code>");
    } else {
      await showAdminUserCard(ctx, chatId, target);
    }
    return;
  }

  if (text === "/qoidalar" || text === "/rules") {
    await ctx.tg.sendHtml(chatId, RULES_TEXT);
    return;
  }

  if (ctx.isAdmin(uid) && text === "/xavfsizlik") {
    const total = Number((await ctx.db.kvGet("sec_stat:total", 0)) || 0);
    const lines = [`▫️ Jami qoidabuzarlik: <b>${total}</b>`];
    for (const [cat, label] of Object.entries(CATEGORY_LABEL)) {
      const n = Number((await ctx.db.kvGet(`sec_stat:${cat}`, 0)) || 0);
      if (n && label) lines.push(`   • ${esc(label)}: ${n}`);
    }
    lines.push("\nBekor qilish: <code>/unblock USER_ID</code>");
    await ctx.tg.sendHtml(chatId, card("🛡 XAVFSIZLIK HISOBOTI", "", lines.join("\n")));
    return;
  }

  if (ctx.isAdmin(uid) && text.startsWith("/unblock")) {
    const target = (text.split(/\s+/)[1] || "").trim();
    if (!/^\d+$/.test(target)) {
      await ctx.tg.sendHtml(chatId, "Foydalanish: <code>/unblock USER_ID</code>");
    } else {
      await ctx.db.kvSet(`block:${target}`, 0);
      await ctx.db.kvSet(`strikes:${target}`, "[]");
      await ctx.db.setAdminBlock(Number(target), false);
      await ctx.tg.sendHtml(chatId, `✅ <code>${target}</code> cheklovi bekor qilindi.`);
    }
    return;
  }

  if (/^\/(help|yordam)(@\w+)?$/i.test(text)) {
    await sendWelcome(ctx, chatId, user);
    return;
  }

  if (/^\/(stats|statistika)(@\w+)?$/i.test(text)) {
    await sendPublicStats(ctx, chatId);
    return;
  }

  // Xabarlarni boshqarish — kanalga a'zolikni talab qilmaydi (foydalanuvchi botni bloklab ketmasligi uchun)
  if (/^\/(sozlamalar|settings)(@\w+)?$/i.test(text)) {
    await showProfile(ctx, chatId, user);
    return;
  }
  if (/^\/(stop|toxtatish)(@\w+)?$/i.test(text)) {
    await ctx.db.setReminders(uid, false);
    await ctx.db.setQuizAlerts(uid, false);
    await ctx.tg.sendHtml(
      chatId,
      "🔕 <b>Eslatma va viktorina xabarlari o'chirildi.</b>\nBotdan odatdagidek foydalanishda davom etishingiz mumkin.\n" +
      "Qayta yoqish: /sozlamalar"
    );
    return;
  }

  if (!await ctx.ensureSub(uid, chatId, user)) return;

  if (/^\/(test)(@\w+)?$/i.test(text)) {
    const qs = await smartSampleQuestions(ctx.db, uid, null, 10);
    return startQuiz(ctx, chatId, user, qs, "quick", "10 talik tezkor test", "q_quick");
  }
  if (/^\/(kun|daily)(@\w+)?$/i.test(text)) return openDailyQuestion(ctx, chatId, uid);
  if (/^\/(top|reyting)(@\w+)?$/i.test(text)) return showRating(ctx, chatId, uid, "m");
  if (/^\/(musobaqa|contest)(@\w+)?$/i.test(text)) return openContestHub(ctx, chatId, uid);
  if (/^\/(mashq|practice)(@\w+)?$/i.test(text)) return openPracticeMenu(ctx, chatId);
  if (/^\/(dars|darslar)(@\w+)?$/i.test(text)) return openLessonsMenu(ctx, chatId, uid);
  if (/^\/(profil|profile)(@\w+)?$/i.test(text)) return showProfile(ctx, chatId, user);
  if (/^\/(taklif|invite)(@\w+)?$/i.test(text)) return sendInvite(ctx, chatId, uid);
  if (/^\/(kanal|guruh|hamkor)(@\w+)?$/i.test(text)) {
    await ctx.db.clearState(uid);
    return openPartnerMenu(ctx, chatId, uid);
  }
  {
    // /kanal @username — kanal yoki guruhni to'g'ridan-to'g'ri ulash
    const cm = text.match(/^\/(?:kanal|guruh|hamkor)(?:@\w+)?\s+(\S+)/i);
    if (cm) {
      const ref = parseChatRef(null, cm[1]);
      if (!ref) return ctx.tg.sendHtml(chatId, "⚠️ Namuna: <code>/kanal @kanal_nomi</code>");
      const r = await connectChat(ctx, uid, ref);
      return ctx.tg.sendHtml(chatId, r.text, r.ok ? { inline_keyboard: [[btn("📝 Test tayyorlash", `pt:t:${r.chatId}`)], [btn("⚙️ Panel", `pt:c:${r.chatId}`)]] } : null);
    }
  }

  // Admin: hujjat/video/audio yuborsa, uning file_id si qaytariladi (darslar va materiallar bazasi uchun)
  if (ctx.isAdmin(uid) && msg.document && /^\/import(@\w+)?(\s|$)/i.test(text)) {
    return importFromDocument(ctx, chatId, msg, text);
  }
  if (ctx.isAdmin(uid) && (msg.document || msg.video || msg.audio)) {
    const f = msg.document || msg.video || msg.audio;
    await ctx.tg.sendHtml(chatId, `📎 <b>file_id</b> (darslar.json / sertifikat.json dagi <code>"fayl"</code> maydoniga qo'ying):\n\n<code>${esc(f.file_id)}</code>`);
    return;
  }

  if (MENU_BUTTONS.has(text)) {
    await ctx.db.clearState(uid);
    if (text === BTN_ADMIN && ctx.isAdmin(uid)) return openAdminMenu(ctx, chatId);
    if (text === BTN_QUIZ) return openQuizMenu(ctx, chatId);
    if (text === BTN_CONTEST) return openContestHub(ctx, chatId, uid);
    if (text === BTN_CERT) return openCertMenu(ctx, chatId);
    if (text === BTN_LESSONS) return openLessonsMenu(ctx, chatId, uid);
    if (text === BTN_DAILY) return openDailyQuestion(ctx, chatId, uid);
    if (text === BTN_MISTAKES) return openMistakes(ctx, chatId, uid);
    if (text === BTN_RESEARCH) return openResearchMenu(ctx, chatId);
    if (text === BTN_TRANSLIT) return openTranslitMenu(ctx, chatId, uid);
    if (text === BTN_TOOLS) return openToolsMenu(ctx, chatId);
    if (text === BTN_RATING) return showRating(ctx, chatId, uid, "m");
    if (text === BTN_PROFILE) return showProfile(ctx, chatId, user);
    if (text === BTN_PARTNER) return openPartnerMenu(ctx, chatId, uid);
  }

  const st = await ctx.db.getState(uid, 1800);
  if (st && st.action !== "quiz") {
    if (await handleAdminState(ctx, chatId, uid, st, text)) return;
    if (await handlePartnerState(ctx, chatId, uid, st, text, msg)) return;

    if (st.action === "await_essay") {
      const photo = msg.photo ? msg.photo[msg.photo.length - 1].file_id : null;
      if (!photo && text.length < 40) {
        await ctx.tg.sendHtml(chatId, "⚠️ Esse matni kamida 40 belgidan iborat bo'lsin.");
        return;
      }
      await ctx.db.clearState(uid);
      await runEssayReview(ctx, chatId, uid, text, photo);
      return;
    }
    if (st.action === "udk" && text) {
      await handleUdkText(ctx, chatId, uid, st, text);
      return;
    }
    if (st.action === "await_research" && text) {
      await ctx.db.clearState(uid);
      await runResearch(ctx, chatId, uid, st.data.kind, text);
      return;
    }
    if (st.action === "await_translit" && text) {
      await runTranslit(ctx, chatId, uid, text, st.data.mode);
      return;
    }
    if (st.action === "await_tool" && text) {
      await ctx.db.clearState(uid);
      await runTool(ctx, chatId, uid, st.data.kind, text);
      return;
    }
    if (st.action === "await_exam" && text) {
      const m = text.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(.+))?$/);
      if (!m) {
        await ctx.tg.sendHtml(chatId, "⚠️ Format noto'g'ri. Namuna: <code>2026-05-20 Milliy sertifikat</code>");
        return;
      }
      await ctx.db.clearState(uid);
      await ctx.db.setExam(uid, (m[2] || "Milliy sertifikat").slice(0, 60), m[1]);
      await ctx.tg.sendHtml(chatId, `✅ Imtihon sanasi saqlandi: <b>${m[1]}</b> (${esc(m[2] || "Milliy sertifikat")})`);
      return;
    }
    if (st.action === "await_class_name" && text) {
      await ctx.db.clearState(uid);
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      await ctx.db.createClass(code, uid, text);
      await ctx.tg.sendHtml(
        chatId,
        card(
          "✅ Yangi sinf ochildi!",
          esc(text),
          `Sinf kodi: <code>${code}</code>\n` +
          `O'quvchilar uchun tezkor havola:\n<code>https://t.me/${ctx.cfg.BOT_USERNAME}?start=cls_${code}</code>`
        )
      );
      return;
    }
    if (st.action === "await_class_code" && text) {
      await ctx.db.clearState(uid);
      const code = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
      const cls = await ctx.db.getClass(code);
      if (!cls) {
        await ctx.tg.sendHtml(chatId, "❌ Bunday kodli sinf topilmadi.");
        return;
      }
      await ctx.db.joinClass(code, uid, ctx.displayName(user));
      await ctx.tg.sendHtml(chatId, `🎓 Siz <b>${esc(cls.name)}</b> sinfiga muvaffaqiyatli qo'shildingiz!`);
      return;
    }
    if (st.action === "await_class_ai" && text) {
      await ctx.db.clearState(uid);
      await createClassTest(ctx, chatId, uid, st.data.code, text);
      return;
    }
  }

  // Testdagi ochiq/yozma savolga javob
  if (await handleTextAnswer(ctx, chatId, uid, text)) return;

  if (text) {
    const { questions, exactCount } = searchTopicQuestions(text, 3);
    if (exactCount > 0 && text.length >= 3) {
      const preview = questions
        .map((q, i) => `<b>${i + 1}. ${esc(q.question)}</b>\n✔️ Javob: <b>${esc(q.options[q.correct_option_id])}</b>`)
        .join("\n\n");
      await ctx.tg.sendHtml(
        chatId,
        card(`🔎 «${esc(text.slice(0, 40))}» bo'yicha bazadan topildi`, `${exactCount} ta mos savol`, preview),
        mainMenu(ctx.isAdmin(uid))
      );
    } else {
      await ctx.tg.sendHtml(
        chatId,
        "📌 Kerakli bo'limni pastki menyudan tanlang (<b>🎯 Testlar</b>, <b>🏆 Musobaqa</b>, <b>🎓 Milliy sertifikat</b>).",
        mainMenu(ctx.isAdmin(uid))
      );
    }
  }
}

async function onCallback(ctx, cq) {
  const data = cq.data || "";
  const uid = cq.from.id;
  const chatId = cq.message?.chat?.id;
  const chatType = cq.message?.chat?.type;

  if (chatType === "group" || chatType === "supergroup") {
    if (data.startsWith("gq_")) {
      await handleGroupCallback(ctx, cq, data);
    }
    return;
  }

  // Musobaqa javoblari o'z ogohlantirishini (vaqt tugadi) ko'rsatishi uchun oldindan "answer" qilinmaydi
  if (!data.startsWith("ct:a:")) await ctx.tg.answerCallback(cq.id);

  if (data === "check_sub") {
    if (await ctx.ensureSub(uid, chatId, cq.from, cq.id)) {
      await ctx.tg.deleteMessage(chatId, cq.message.message_id);
      await sendWelcome(ctx, chatId, cq.from);
    }
    return;
  }

  if (data === "del:ask") {
    await ctx.tg.sendHtml(chatId, "🗑 <b>Barcha ma'lumotlaringiz o'chiriladi</b> (ball, yutuqlar, reyting, xatolar banki). Qaytarib bo'lmaydi. Davom etasizmi?", deleteConfirmKb(true));
    return;
  }
  if (data === "del:yes") {
    await ctx.db.deleteUserData(uid);
    await ctx.tg.editHtml(chatId, cq.message.message_id, "✅ Ma'lumotlaringiz o'chirildi. Xohlasangiz, /start orqali qaytadan boshlashingiz mumkin.");
    return;
  }
  if (data === "del:no") {
    await ctx.tg.editHtml(chatId, cq.message.message_id, "👍 Bekor qilindi, ma'lumotlaringiz saqlanib qoladi.");
    return;
  }

  if (!await ctx.ensureSub(uid, chatId, cq.from)) return;

  if (data.startsWith("aud:")) {
    const key = data.slice(4);
    if (AUDIENCES[key]) {
      await ctx.db.setAudience(uid, key);
      await ctx.tg.editHtml(chatId, cq.message.message_id, `✅ Ajoyib! Siz uchun <b>${AUDIENCES[key].label}</b> yo'nalishi tanlandi.\n\n${AUDIENCES[key].tip}`);
    }
    return;
  }
  if (data === "cancel") {
    await ctx.db.clearState(uid);
    await ctx.tg.editHtml(chatId, cq.message.message_id, "❌ Bekor qilindi.");
    return;
  }
  if (data.startsWith("rating:")) {
    await showRating(ctx, chatId, uid, data.slice(7), cq.message.message_id);
    return;
  }
  if (data.startsWith("ct:")) {
    await handleContestCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("res:")) {
    await handleResearchCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("uk:")) {
    await handleUdkCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("pr:")) {
    await handlePracticeCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("ds:")) {
    await handleLessonCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("prof:")) {
    await handleProfileCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("cls:")) {
    await handleClassCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("pt:")) {
    await handlePartnerCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("adm:")) {
    await handleAdminCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("cert:")) {
    if (!await handleMaterialCallback(ctx, cq, data)) await handleCertCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("essay:")) {
    await handleEssayCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("tr_")) {
    await handleTranslitCallback(ctx, cq, data);
    return;
  }
  if (data.startsWith("tool:")) {
    await handleToolCallback(ctx, cq, data);
    return;
  }
  await handleQuizCallback(ctx, cq, data);
}

async function sendWelcome(ctx, chatId, user) {
  const st = await publicStats(ctx).catch(() => null);
  const proof = socialProofLine(st);
  const isAdmin = ctx.isAdmin(user.id);
  const overview = await botOverview(ctx, isAdmin).catch(e => { console.error("botOverview:", e?.message || e); return ""; });
  const txt = card(
    "🎓 AI Tilshunos",
    `Xush kelibsiz, ${esc(user.first_name || "Do'st")}!`,
    (proof ? `${proof}\n\n` : "") +
    "🎯 <b>Testlar</b> — tezkor, BMB 30, Attestatsiya 40\n" +
    "🏆 <b>Musobaqa</b> — har kuni 19:30, 20:00, 21:00 (reytingli)\n" +
    "🎓 <b>Milliy sertifikat</b> — mock, esse tekshirish, materiallar\n" +
    "📚 <b>Online dars</b> — Attestatsiya, BMBA, Milliy sertifikat materiallari\n" +
    "🔤 <b>Alifbo o'girish</b> · 🛠 <b>Til vositalari</b>\n" +
    "🥇 <b>Oylik reyting</b>, seriya va yutuqlar" +
    (overview ? `\n\n${overview}` : "") +
    "\n\n<i>Pastdagi menyudan boshlang yoki /test ni yuboring 👇</i>"
  );
  await ctx.tg.sendHtml(chatId, txt, mainMenu(isAdmin));
  const prefs = await ctx.db.getPrefs(user.id);
  if (!prefs.audience) {
    await ctx.tg.sendHtml(chatId, "🙋 <b>Siz kimsiz?</b> Shunga qarab maslahat beramiz:", audienceKb());
  }
}

async function sendPublicStats(ctx, chatId) {
  const st = await publicStats(ctx);
  const lines = [
    `👥 Foydalanuvchilar: <b>${fmtNum(st.users)}</b>`,
    `📅 Oxirgi 7 kunda faol: <b>${fmtNum(st.weekly)}</b>`,
  ];
  if (st.channel) lines.push(`📢 Kanal a'zolari: <b>${fmtNum(st.channel)}</b>`);
  lines.push(`📝 Yechilgan testlar: <b>${fmtNum(st.tests)}</b>`, `📚 Savollar bazasi: <b>${fmtNum(st.questions)}</b>`);
  await ctx.tg.sendHtml(
    chatId,
    card("📊 AI Tilshunos statistikasi", "Hamma uchun ochiq", lines.join("\n")),
    shareKb(ctx.cfg.BOT_USERNAME, 0)
  );
}

async function sendInvite(ctx, chatId, uid) {
  const link = `https://t.me/${ctx.cfg.BOT_USERNAME}?start=ref_${uid}`;
  await ctx.tg.sendHtml(
    chatId,
    card("🤝 Do'stingizni taklif qiling", "Har bir yangi do'st uchun +30 XP", `Shaxsiy havolangiz:\n<code>${link}</code>`),
    shareKb(ctx.cfg.BOT_USERNAME, uid)
  );
}

/**
 * Foydalanuvchi botni to'xtatdi (bloklagan) yoki qayta yoqdi (blokdan chiqardi).
 * - bloklasa: bazada «blok» deb belgilanadi (sana va soni bilan), unga ommaviy xabar yuborilmaydi;
 * - blokdan chiqarsa: faol holatga qaytadi va (yoqilgan bo'lsa) «qaytganingiz bilan» xabari yuboriladi.
 * Admin o'zi bloklagan foydalanuvchi bu yo'l bilan blokdan chiqmaydi.
 */
async function onMyChatMember(ctx, ev) {
  if (["channel", "group", "supergroup"].includes(ev.chat?.type)) {
    await trackMembership(ctx.db, ev).catch(e => console.error("trackMembership:", e.message));
    await onPartnerMemberUpdate(ctx, ev); // bot kanal/guruhga qo'shildi yoki chiqarildi
    return;
  }
  if (ev.chat?.type !== "private") return;
  const uid = ev.from?.id;
  if (!uid) return;
  const status = ev.new_chat_member?.status;
  if (status === "kicked" || status === "left") {
    await ctx.db.blockMany([uid], "user");
    return;
  }
  if (status !== "member") return;
  const wasGone = await ctx.db.markReturned(uid);
  if (!wasGone || !ctx.cfg.WELCOME_BACK) return;
  try {
    const u = await ctx.db.getUser(uid);
    const name = esc(ev.from.first_name || u?.first_name || "Do'st");
    await ctx.tg.sendHtml(
      uid,
      card(
        "👋 Qaytganingiz bilan!",
        `Xush kelibsiz, ${name}`,
        `Ballaringiz va yutuqlaringiz saqlanib turibdi: <b>${Number(u?.points || 0)} XP</b>.\n` +
        "Davom etish uchun pastdagi tugmalardan birini bosing yoki /start yuboring."
      ),
      { inline_keyboard: [[btn("🎲 Tezkor test", "q_quick"), btn("📅 Kun savoli", "daily_start")]] }
    );
  } catch {}
}

async function openDailyQuestion(ctx, chatId, uid) {
  const u = await ctx.db.getUser(uid);
  const q = dailyQuestion();
  if (!q) return;
  const opts = q.options.map((o, i) => `<b>${LETTER[i]})</b> ${esc(o)}`).join("\n");
  await ctx.tg.sendHtml(
    chatId,
    card(
      "📅 Bugungi kun savoli",
      esc(q.bolim || "Ona tili"),
      `${esc(q.question)}\n\n${opts}\n\n` +
      (u?.daily_done ? "<i>Bugungi kun savolini yechgansiz, qayta mashq qilishingiz mumkin.</i>" : "<i>To'g'ri javob uchun <b>+20 XP</b>!</i>")
    ),
    { inline_keyboard: [[btn("▶️ Javob berish", "daily_start")]] }
  );
}

async function openMistakes(ctx, chatId, uid) {
  const cnt = await ctx.db.countMistakes(uid);
  if (!cnt) {
    await ctx.tg.sendHtml(
      chatId,
      card("🔁 Xatolar ustida ishlash", "Xatolar banki bo'sh", "🎉 Sizda tuzatilmagan xato savollar yo'q! Yangi test yechib bilimingizni sinang.")
    );
    return;
  }
  await ctx.tg.sendHtml(
    chatId,
    card(
      "🔁 Xatolar ustida ishlash",
      `Saqlangan xatolar: ${cnt} ta`,
      "Testlarda xato javob bergan savollaringiz shu yerda yig'iladi. To'g'ri javob bersangiz ro'yxatdan o'chiriladi."
    ),
    { inline_keyboard: [[btn(`▶️ Xatolarni ishlash (${Math.min(15, cnt)} ta)`, "mistakes_start")]] }
  );
}
