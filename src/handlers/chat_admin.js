// 💬 Admin: bot qo'shilgan kanal/guruhlarni ko'rish va hammasiga yoki tanlanganiga xabar yuborish.
import { esc, card } from "../textfmt.js";
import { btn } from "../keyboards.js";
import { activeChats, seedChats, saveChat, deactivateChat, chatKind } from "../chats.js";
import { runChatsJob } from "../jobs.js";
import { parseChatRef } from "./partner.js";

const PER_PAGE = 8;
const selKey = uid => `bc_sel:${uid}`;

async function getSel(ctx, uid) {
  try { return new Set(JSON.parse((await ctx.db.kvGet(selKey(uid), "[]")) || "[]")); }
  catch { return new Set(); }
}
const setSel = (ctx, uid, set) => ctx.db.kvSet(selKey(uid), JSON.stringify([...set]));
const icon = c => (c.kind === "channel" ? "📢" : "👥");

export async function openChatsPanel(ctx, chatId, uid, page = 0, mid = null) {
  await seedChats(ctx);
  const chats = await activeChats(ctx.db);
  const sel = await getSel(ctx, uid);
  const chosen = chats.filter(c => sel.has(c.chat_id)).length;
  const pages = Math.max(1, Math.ceil(chats.length / PER_PAGE));
  const pg = Math.max(0, Math.min(pages - 1, page));
  const kb = chats.slice(pg * PER_PAGE, (pg + 1) * PER_PAGE).map(c => [
    btn(`${sel.has(c.chat_id) ? "✅" : "⬜️"} ${icon(c)} ${c.title}`.slice(0, 55), `adm:bc:t:${c.chat_id}:${pg}`),
  ]);
  const nav = [];
  if (pg > 0) nav.push(btn("⬅️", `adm:bc:p:${pg - 1}`));
  if (pg + 1 < pages) nav.push(btn("➡️", `adm:bc:p:${pg + 1}`));
  if (nav.length) kb.push(nav);
  if (chats.length) {
    kb.push([btn("☑️ Hammasini tanlash", `adm:bc:all:${pg}`), btn("✖️ Tozalash", `adm:bc:none:${pg}`)]);
    kb.push([btn(`✉️ Tanlanganlarga (${chosen})`, "adm:bc:sel")]);
    kb.push([btn(`📣 Hammasiga (${chats.length})`, "adm:bc:every")]);
  }
  kb.push([btn("➕ Qo'lda qo'shish", "adm:bc:add"), btn("🔄 Tekshirish", "adm:bc:check")]);
  kb.push([btn("🔙 Admin panel", "adm:menu")]);
  const channels = chats.filter(c => c.kind === "channel").length;
  const txt = card(
    "💬 Kanal va guruhlar",
    `Kanal: ${channels} · Guruh: ${chats.length - channels}${pages > 1 ? ` · sahifa ${pg + 1}/${pages}` : ""}`,
    (chats.length ? "Kerakli chatlarni belgilang yoki hammasiga yuboring." : "Hozircha ro'yxat bo'sh.") +
    "\n\n<i>Ro'yxatda ko'rinmagan chat bo'lsa: «Qo'lda qo'shish» yoki o'sha guruhda bitta buyruq yozing.</i>"
  );
  if (mid) await ctx.tg.editHtml(chatId, mid, txt, { inline_keyboard: kb });
  else await ctx.tg.sendHtml(chatId, txt, { inline_keyboard: kb });
}

async function askMessage(ctx, chatId, uid, targets) {
  if (!targets.length) return ctx.tg.sendHtml(chatId, "⚠️ Avval kamida bitta chatni belgilang.");
  await ctx.db.setState(uid, "adm_bc_msg", { targets });
  await ctx.tg.sendHtml(
    chatId,
    `✍️ <b>${targets.length} ta chatga</b> yuboriladigan xabarni yuboring: matn, rasm, video, hujjat yoki audio. Formatlash saqlanadi.`,
    { inline_keyboard: [[btn("❌ Bekor qilish", "adm:bc:cancel")]] }
  );
}

/** Admin yuborgan xabar (adm_bc_msg holatida): ko'rinishini qaytaradi va tasdiq so'raydi. */
export async function handleChatsMessage(ctx, chatId, uid, msg, st) {
  const targets = st.data.targets || [];
  await ctx.db.setState(uid, "adm_bc_confirm", { targets, mid: msg.message_id });
  await ctx.tg.call("copyMessage", { chat_id: chatId, from_chat_id: chatId, message_id: msg.message_id });
  await ctx.tg.sendHtml(
    chatId,
    `👆 Xabar shunday ko'rinadi. <b>${targets.length} ta chatga</b> yuborilsinmi?`,
    { inline_keyboard: [[btn("✅ Yuborish", "adm:bc:go"), btn("❌ Bekor qilish", "adm:bc:cancel")]] }
  );
}

export async function handleChatsState(ctx, chatId, uid, st, text, msg) {
  if (st.action !== "adm_bc_add") return false;
  const ref = parseChatRef(msg, text);
  let chat = null;
  if (ref) { try { chat = await ctx.tg.getChat(ref); } catch {} }
  if (!chat || chat.type === "private" || !await botCanPost(ctx, chat.id, chatKind(chat.type))) {
    await ctx.tg.sendHtml(chatId, "❌ Chat topilmadi yoki bot u yerda xabar yubora olmaydi. <code>@username</code> yoki forward yuboring.",
      { inline_keyboard: [[btn("❌ Bekor qilish", "adm:bc:cancel")]] });
    return true;
  }
  await ctx.db.clearState(uid);
  await saveChat(ctx.db, chat, true);
  await ctx.tg.sendHtml(chatId, `✅ <b>${esc(chat.title || chat.username)}</b> ro'yxatga qo'shildi.`, { inline_keyboard: [[btn("💬 Ro'yxat", "adm:bc:p:0")]] });
  return true;
}

async function botCanPost(ctx, cid, kind) {
  const me = await ctx.tg.getMe();
  const m = await ctx.tg.getChatMember(cid, me.id).catch(() => null);
  if (!m) return false;
  if (kind === "channel") return m.status === "creator" || (m.status === "administrator" && m.can_post_messages !== false);
  return !["left", "kicked"].includes(m.status) && !(m.status === "restricted" && m.can_send_messages === false);
}

export async function handleChatsCallback(ctx, cq, parts) {
  const uid = cq.from.id;
  if (!ctx.isAdmin(uid)) return true;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const op = parts[2];

  if (op === "p") { await ctx.db.clearState(uid); await openChatsPanel(ctx, chatId, uid, Number(parts[3]) || 0, mid); return true; }
  if (op === "t") {
    const sel = await getSel(ctx, uid);
    if (!sel.delete(parts[3])) sel.add(parts[3]);
    await setSel(ctx, uid, sel);
    await openChatsPanel(ctx, chatId, uid, Number(parts[4]) || 0, mid);
    return true;
  }
  if (op === "all" || op === "none") {
    await setSel(ctx, uid, new Set(op === "all" ? (await activeChats(ctx.db)).map(c => c.chat_id) : []));
    await openChatsPanel(ctx, chatId, uid, Number(parts[3]) || 0, mid);
    return true;
  }
  if (op === "sel" || op === "every") {
    const sel = await getSel(ctx, uid);
    const all = (await activeChats(ctx.db)).map(c => c.chat_id);
    await askMessage(ctx, chatId, uid, op === "every" ? all : all.filter(id => sel.has(id)));
    return true;
  }
  if (op === "add") {
    await ctx.db.setState(uid, "adm_bc_add", {});
    await ctx.tg.sendHtml(chatId, "➕ Kanal/guruh <code>@username</code> sini yoki kanaldan forward qilingan xabarni yuboring.");
    return true;
  }
  if (op === "check") {
    // Bepul tarifdagi so'rovlar chegarasi: bir bosishda eng eski 20 ta chat tekshiriladi
    const chats = (await activeChats(ctx.db)).sort((a, b) => a.updated_at - b.updated_at).slice(0, 20);
    let removed = 0;
    for (const c of chats) {
      let chat = null;
      try { chat = await ctx.tg.getChat(c.chat_id); }
      catch (e) {
        if (e?.code === 403 || /chat not found|kicked|not a member/i.test(String(e?.message))) { await deactivateChat(ctx.db, c.chat_id); removed++; }
        continue;
      }
      if (await botCanPost(ctx, c.chat_id, c.kind)) await saveChat(ctx.db, chat, true);
      else { await deactivateChat(ctx.db, c.chat_id); removed++; }
    }
    await ctx.tg.sendHtml(chatId, `🔄 ${chats.length} ta chat tekshirildi, ro'yxatdan chiqarildi: <b>${removed}</b>.`);
    await openChatsPanel(ctx, chatId, uid, 0, mid);
    return true;
  }
  if (op === "cancel") {
    await ctx.db.clearState(uid);
    await ctx.tg.editHtml(chatId, mid, "❌ Bekor qilindi.", { inline_keyboard: [[btn("💬 Kanal va guruhlar", "adm:bc:p:0")]] });
    return true;
  }
  if (op === "go") {
    const st = await ctx.db.getState(uid, 1800);
    if (st?.action !== "adm_bc_confirm") return true;
    await ctx.db.clearState(uid);
    const { targets, mid: source } = st.data;
    const id = await ctx.db.createJob("chats", { from: chatId, mid: source, targets }, chatId);
    await ctx.tg.editHtml(chatId, mid, `📬 ${targets.length} ta chatga yuborilmoqda. Tugagach hisobot keladi.`);
    // Birinchi bo'lak darhol ketadi, qolgani har daqiqada davom etadi
    await runChatsJob(ctx, { id, payload: JSON.stringify({ from: chatId, mid: source, targets }), cursor: 0, sent: 0, failed: 0, notify_chat: chatId });
    return true;
  }
  return true;
}
