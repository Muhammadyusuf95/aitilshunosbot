import { esc, card } from "../textfmt.js";
import { totalCount, searchTopicQuestions } from "../bank.js";
import { milliyCount } from "../milliy_bank.js";
import { attestCount } from "../attest_bank.js";
import { enqueueBroadcast } from "../jobs.js";
import { adminMenu, adminUsersNav, confirmKb, btn } from "../keyboards.js";
import { tashkentDate, tashkentMonth } from "../config.js";
import {
  postMonthlyRanking, postDailyResults, channelGuideText, channelGuideKb, channelDescription,
  postDailyPoll, pollTick, postEveningProgram, postSlotAnnouncement, logErr,
} from "../channel.js";
import { newAlphabetOn, setNewAlphabet } from "../alifbo.js";
import { handleChatsCallback } from "./chat_admin.js";
import { buildDiagnostics, lastErrText } from "../diagnostics.js";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function openAdminMenu(ctx, chatId, editMid = null) {
  const c = await ctx.db.userCounts();
  const s = await ctx.db.summaryCounts();
  const pc = await ctx.db.partnerCount().catch(() => ({ total: 0, channels: 0 }));
  const txt = card(
    "🛡 Admin boshqaruv paneli",
    `Cloudflare Workers · ${ctx.cfg.BOT_VERSION}`,
    `👥 Jami foydalanuvchilar: <b>${c.total}</b> (faol: ${c.active})\n` +
    `🚪 Botni to'xtatganlar: <b>${c.left}</b> (7 kunda: +${c.leftWeek}) · 🔙 Qaytganlar: <b>${c.returned}</b> (7 kunda: +${c.returnedWeek})\n` +
    (c.adminBlocked ? `🚫 Admin bloklagan: <b>${c.adminBlocked}</b>\n` : "") +
    `📅 Bugun faol: <b>${c.today}</b> · Haftada: <b>${c.week}</b>\n` +
    `📝 Yechilgan testlar: <b>${s.tests}</b> (${s.participants} qatnashchi)\n` +
    `📚 Savollar bazasi: <b>${totalCount()} ta</b> · 🎓 Milliy sertifikat bazasi: <b>${milliyCount()} ta</b> · 👩‍🏫 Attestatsiya bazasi: <b>${attestCount()} ta</b>\n` +
    `📣 Hamkor kanal/guruhlar: <b>${pc.total}</b> (kanal: ${pc.channels}, guruh: ${pc.total - pc.channels})`
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, adminMenu());
  else await ctx.tg.sendHtml(chatId, txt, adminMenu());
}

export async function handleAdminCallback(ctx, cq, data) {
  const uid = cq.from.id;
  if (!ctx.isAdmin(uid)) return false;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const parts = data.split(":");
  const sub = parts[1];

  if (sub === "alifbo") {
    let on = await newAlphabetOn(ctx.db);
    if (parts[2]) { on = parts[2] === "new"; await setNewAlphabet(ctx.db, on); }
    await ctx.tg.editHtml(cq.message.chat.id, cq.message.message_id,
      `🔤 <b>Alifbo</b>\n\nHozir: <b>${on ? "yangi (Ö, Ğ, Ş, Ç)" : "eski"}</b>\nBazadagi matnlar o'zgarmaydi.`,
      { inline_keyboard: [
        [{ text: on ? "↩️ Eski alifboga qaytarish" : "✅ Yangi alifboni yoqish", callback_data: `adm:alifbo:${on ? "old" : "new"}` }],
        [{ text: "🔙 Admin panel", callback_data: "adm:menu" }],
      ] });
    return true;
  }
  if (sub === "bc") return handleChatsCallback(ctx, cq, parts);
  if (sub === "menu" || sub === "stats") {
    await openAdminMenu(ctx, chatId, mid);
    return true;
  }
  if (sub === "users") {
    const page = Number(parts[2] || 0);
    const c = await ctx.db.userCounts();
    const per = 10;
    const totalPages = Math.max(1, Math.ceil(c.total / per));
    const rows = await ctx.db.usersPage(page, per);
    const lines = rows.map((u, idx) => {
      const num = page * per + idx + 1;
      const st = u.status === "blocked" ? (u.block_by === "admin" ? "🚫" : "🚪") : "✅";
      const un = u.username ? `@${u.username}` : "";
      return `${num}. ${st} <code>${u.user_id}</code> <b>${esc(u.first_name || "-")}</b> ${esc(un)} · <b>${u.points} XP</b>`;
    });
    await ctx.tg.editHtml(
      chatId,
      mid,
      card(
        `👥 Foydalanuvchilar (${page + 1}/${totalPages})`,
        `Jami: ${c.total} · Faol: ${c.active}`,
        (lines.join("\n") || "Ro'yxat bo'sh") +
        "\n\n<i>Batafsil ko'rish uchun: <code>/user ID</code></i>"
      ),
      adminUsersNav(page, totalPages)
    );
    return true;
  }
  if (sub === "user_find") {
    await ctx.db.setState(uid, "adm_user_find", {});
    await ctx.tg.sendHtml(chatId, "🔍 <b>Foydalanuvchi ID raqamini yoki ismini yuboring:</b>");
    return true;
  }
  if (sub === "toggle_block") {
    const target = Number(parts[2]);
    const u = await ctx.db.getUser(target);
    if (!u) return true;
    const nextStatus = u.status === "blocked" ? "active" : "blocked";
    await ctx.db.setAdminBlock(target, nextStatus === "blocked");
    // Haqiqiy cheklov: bloklangan foydalanuvchi botdan foydalana olmaydi (isBlocked shu kalitni tekshiradi)
    await ctx.db.kvSet(`block:${target}`, nextStatus === "blocked" ? Math.floor(Date.now() / 1000) + 10 * 365 * 86400 : 0);
    await ctx.tg.sendHtml(
      chatId,
      nextStatus === "blocked"
        ? `🚫 <code>${target}</code> bloklandi.`
        : `✅ <code>${target}</code> blokdan chiqarildi.`
    );
    return true;
  }
  if (sub === "broadcast") {
    await ctx.db.setState(uid, "adm_broadcast", {});
    await ctx.tg.sendHtml(chatId, "📢 <b>Barcha faol foydalanuvchilarga yuboriladigan xabarni yozing</b> (HTML mumkin):");
    return true;
  }
  if (sub === "broadcast_go") {
    const st = await ctx.db.getState(uid, 600);
    const text = st?.data?.text;
    await ctx.db.clearState(uid);
    if (!text) return true;
    const total = (await ctx.db.userCounts()).active;
    await enqueueBroadcast(ctx, text, chatId);
    await ctx.tg.editHtml(
      chatId,
      mid,
      `📬 Xabar navbatga qo'yildi (~${total} ta foydalanuvchi).\nBepul tarif chegarasi uchun u daqiqasiga ~38 tadan bo'laklab yuboriladi; tugagach hisobot keladi.`
    );
    return true;
  }
  if (sub === "ch_post") {
    await ctx.db.setState(uid, "adm_ch_post", {});
    await ctx.tg.sendHtml(chatId, `📣 <b>${esc(ctx.cfg.CHANNEL_USERNAME)}</b> kanaliga joylanadigan post matnini yuboring:`);
    return true;
  }
  if (sub === "ch_test") {
    await ctx.db.setState(uid, "adm_ch_test", {});
    await ctx.tg.sendHtml(
      chatId,
      "📝 <b>Kanal testi mavzusini yozing</b> (masalan: <i>Imlo</i>, <i>Adabiyot</i>, <i>Sintaksis</i> yoki <i>Aralash</i> — bazadan 10 ta savol olinadi):"
    );
    return true;
  }
  // ===== Kanal diagnostikasi va qo'lda sinash =====
  if (sub === "diag") {
    await ctx.tg.sendHtml(chatId, await buildDiagnostics(ctx), { inline_keyboard: [
      [btn("📅 Kun savolini yuborish", "adm:t_daily"), btn("🎲 Aralash testdan 1 poll", "adm:t_poll")],
      [btn("🌙 Kechki dastur posti", "adm:t_program")],
      [btn("🏛 BMB e'loni", "adm:t_slot:bmb"), btn("📚 Mavzu e'loni", "adm:t_slot:topic"), btn("👩‍🏫 Attest. e'loni", "adm:t_slot:attest")],
      [btn("🔄 Yangilash", "adm:diag")],
    ] });
    return true;
  }
  if (sub === "t_daily") {
    const ok = await postDailyPoll(ctx, tashkentDate()).catch(async e => { await logErr(ctx, "test daily", e); return false; });
    await ctx.tg.sendHtml(chatId, ok ? "✅ Kun savoli kanalga yuborildi." : `⚠️ Yuborilmadi.\n${await lastErrText(ctx)}`);
    return true;
  }
  if (sub === "t_poll") {
    try {
      const r = await pollTick(ctx, tashkentDate(), "00:00", { force: true });
      await ctx.tg.sendHtml(chatId, r === "poll" ? "✅ Aralash testdan navbatdagi poll kanalga yuborildi (10 tagacha davom etadi)." : `ℹ️ Natija: <code>${esc(r)}</code>`);
    } catch (e) {
      await logErr(ctx, "test poll", e);
      await ctx.tg.sendHtml(chatId, `⚠️ Yuborilmadi.\n${await lastErrText(ctx)}`);
    }
    return true;
  }
  if (sub === "t_program") {
    try { await postEveningProgram(ctx, tashkentDate()); await ctx.tg.sendHtml(chatId, "✅ Kechki dastur posti kanalga yuborildi."); }
    catch (e) { await logErr(ctx, "test program", e); await ctx.tg.sendHtml(chatId, `⚠️ Yuborilmadi.\n${await lastErrText(ctx)}`); }
    return true;
  }
  if (sub === "t_slot") {
    try { await postSlotAnnouncement(ctx, data.split(":")[2], tashkentDate()); await ctx.tg.sendHtml(chatId, "✅ E'lon kanalga yuborildi."); }
    catch (e) { await logErr(ctx, "test slot", e); await ctx.tg.sendHtml(chatId, `⚠️ Yuborilmadi.\n${await lastErrText(ctx)}`); }
    return true;
  }
  if (sub === "ch_board") {
    const ok = await postMonthlyRanking(ctx, tashkentMonth(), { final: false });
    await ctx.tg.sendHtml(chatId, ok ? "✅ Oylik reyting kanalga joylandi!" : "ℹ️ Bu oy hali reyting ma'lumotlari yo'q.");
    return true;
  }
  if (sub === "ch_day") {
    const ok = await postDailyResults(ctx, tashkentDate());
    await ctx.tg.sendHtml(chatId, ok ? "✅ Bugungi natijalar kanalga joylandi (TOP-3 ga bonus berildi)." : "ℹ️ Bugun hali musobaqa natijalari yo'q.");
    return true;
  }
  if (sub === "ch_guide") {
    try {
      const m = await ctx.tg.sendHtml(ctx.cfg.CHANNEL_USERNAME, channelGuideText(ctx.cfg), channelGuideKb(ctx.cfg));
      const notes = [];
      try { await ctx.tg.pinChatMessage(ctx.cfg.CHANNEL_USERNAME, m.message_id); notes.push("📌 postni pin qildim"); } catch { notes.push("⚠️ pin qilish uchun botga «Xabarlarni mahkamlash» huquqi kerak"); }
      try { await ctx.tg.setChatDescription(ctx.cfg.CHANNEL_USERNAME, channelDescription()); notes.push("📝 kanal tavsifi yangilandi"); } catch { notes.push("⚠️ tavsifni o'zgartirish uchun botga «Kanal ma'lumotlarini o'zgartirish» huquqi kerak"); }
      await ctx.tg.sendHtml(chatId, `✅ Kanal qo'llanmasi joylandi.\n${notes.join("\n")}`);
    } catch (e) {
      await ctx.tg.sendHtml(chatId, `⚠️ Kanalga yuborib bo'lmadi: ${esc(e.message)}\nBot kanalda admin va xabar yuborish huquqiga ega ekanini tekshiring.`);
    }
    return true;
  }
  if (sub === "export") {
    const rows = await ctx.db.exportUsers();
    const header = "user_id,username,first_name,points,streak,best_streak,status,last_active,invites";
    const csv = [
      header,
      ...rows.map(r =>
        [r.user_id, r.username, r.first_name, r.points, r.streak, r.best_streak, r.status, r.last_active, r.invites]
          .map(v => `"${String(v ?? "").replace(/"/g, '""')}"`)
          .join(",")
      ),
    ].join("\n");
    await ctx.tg.sendDocumentBytes(chatId, new TextEncoder().encode("\uFEFF" + csv), "users_export.csv", `Jami: ${rows.length} ta`);
    return true;
  }
  if (sub === "health") {
    const t0 = Date.now();
    await ctx.db.one("SELECT 1 AS ok");
    const dbMs = Date.now() - t0;
    await ctx.tg.sendHtml(
      chatId,
      card(
        "💚 Tizim holati",
        ctx.cfg.BOT_VERSION,
        `• Runtime: <b>Cloudflare Workers (Edge)</b>\n` +
        `• D1 Database: <b>OK (${dbMs} ms)</b>\n` +
        `• Durable Objects (Guruh viktorina): <b>Faol</b>\n` +
        `• Ishlash rejimi: <b>Offline baza (${totalCount()} savol) ✅</b>`
      )
    );
    return true;
  }
  return false;
}

export async function showAdminUserCard(ctx, chatId, targetId) {
  const u = await ctx.db.getUser(targetId);
  if (!u) {
    await ctx.tg.sendHtml(chatId, "❌ Bunday ID raqamli foydalanuvchi topilmadi.");
    return;
  }
  const st = await ctx.db.userStats(targetId);
  const acc = st.total ? Math.round((100 * st.correct) / st.total) : 0;
  const blockLabel = u.status === "blocked" ? "✅ Blokdan chiqarish" : "🚫 Bloklash";
  await ctx.tg.sendHtml(
    chatId,
    card(
      `👤 ${esc(u.first_name || "Foydalanuvchi")}`,
      `ID: ${u.user_id} · ${u.username ? `@${esc(u.username)}` : "username yo'q"}`,
      `• Holati: <b>${u.status === "blocked" ? (u.block_by === "admin" ? "Admin bloklagan 🚫" : "Botni to'xtatgan 🚪") : "Faol ✅"}</b>\n` +
      (u.blocked_at && u.status === "blocked" ? `• To'xtatgan vaqti (UTC): <code>${esc(u.blocked_at)}</code>\n` : "") +
      (u.returned_at ? `• Oxirgi qaytishi (UTC): <code>${esc(u.returned_at)}</code>\n` : "") +
      `• Umumiy XP: <b>${u.points}</b>\n` +
      `• Seriya (Streak): <b>${u.streak} kun</b> (rekord: ${u.best_streak})\n` +
      `• Yechilgan testlar: <b>${st.tests} ta</b> (${st.correct}/${st.total} — ${acc}%)\n` +
      `• So'nggi faollik: <code>${esc(u.last_active || "-")}</code>`
    ),
    {
      inline_keyboard: [
        [btn(blockLabel, `adm:toggle_block:${u.user_id}`)],
        [btn("🔙 Foydalanuvchilar ro'yxati", "adm:users:0")],
      ],
    }
  );
}

export async function handleAdminState(ctx, chatId, uid, st, text) {
  if (st.action === "adm_user_find" && text) {
    await ctx.db.clearState(uid);
    const q = text.trim();
    if (/^\d+$/.test(q)) {
      await showAdminUserCard(ctx, chatId, Number(q));
      return true;
    }
    const row = await ctx.db.one(
      "SELECT user_id FROM users WHERE LOWER(first_name) LIKE ? OR LOWER(username) LIKE ? LIMIT 1",
      [`%${q.toLowerCase()}%`, `%${q.replace(/^@/, "").toLowerCase()}%`]
    );
    if (row?.user_id) {
      await showAdminUserCard(ctx, chatId, row.user_id);
    } else {
      await ctx.tg.sendHtml(chatId, "❌ Foydalanuvchi topilmadi.");
    }
    return true;
  }
  if (st.action === "adm_broadcast") {
    await ctx.db.setState(uid, "adm_broadcast_confirm", { text });
    await ctx.tg.sendHtml(
      chatId,
      `<b>Ko'rinishi:</b>\n━━━━━━━━━━━━━━━\n${text}\n━━━━━━━━━━━━━━━\nHammaga yuborilsinmi?`,
      confirmKb("adm:broadcast_go", "adm:menu")
    );
    return true;
  }
  if (st.action === "adm_ch_post") {
    await ctx.db.clearState(uid);
    await ctx.tg.sendHtml(ctx.cfg.CHANNEL_USERNAME, text);
    await ctx.tg.sendHtml(chatId, "✅ Post kanalga joylandi!");
    return true;
  }
  if (st.action === "adm_ch_test") {
    await ctx.db.clearState(uid);
    const { questions, matchedLabel } = searchTopicQuestions(text, 10);
    if (!questions.length) {
      await ctx.tg.sendHtml(chatId, "⚠️ Bazada savollar topilmadi.");
      return true;
    }
    const title = matchedLabel || text;
    const tid = await ctx.db.addChannelTest(title, questions, 30);
    const link = `https://t.me/${ctx.cfg.BOT_USERNAME}?start=chtest_${tid}`;
    await ctx.tg.sendHtml(
      ctx.cfg.CHANNEL_USERNAME,
      card(
        `📝 Yangi onlayn test · ${esc(title)}`,
        `${questions.length} ta savol · natijangiz darhol jadvalga tushadi`,
        "Quyidagi tugma orqali botga o'tib testni ishlang:"
      ),
      { inline_keyboard: [[{ text: "🎯 Testni boshlash", url: link }]] }
    );
    await ctx.tg.sendHtml(chatId, `✅ Test #${tid} (${esc(title)}) kanalga joylandi!`);
    return true;
  }
  return false;
}
