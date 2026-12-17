// 💬 Bot qo'shilgan guruh va kanallar ro'yxati (D1). Telegram bunday ro'yxatni bermaydi, shuning uchun bot o'zi yozib boradi.
const DDL = `CREATE TABLE IF NOT EXISTS bot_chats (
  chat_id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, username TEXT, active INTEGER DEFAULT 1, updated_at INTEGER
)`;

export async function ensureChats(db) {
  if (globalThis.__aitChats === db) return;
  await db.run(DDL);
  globalThis.__aitChats = db;
}

const now = () => Math.floor(Date.now() / 1000);
export const chatKind = type => (type === "channel" ? "channel" : "group");

export async function saveChat(db, chat, active = true) {
  await ensureChats(db);
  await db.run(
    "INSERT INTO bot_chats (chat_id, kind, title, username, active, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT (chat_id) DO UPDATE SET kind = excluded.kind, title = excluded.title, username = excluded.username, active = excluded.active, updated_at = excluded.updated_at",
    [String(chat.id), chatKind(chat.type), chat.title || chat.username || String(chat.id), chat.username || "", active ? 1 : 0, now()]
  );
}

export async function deactivateChat(db, chatId) {
  await ensureChats(db);
  await db.run("UPDATE bot_chats SET active = 0, updated_at = ? WHERE chat_id = ?", [now(), String(chatId)]);
}

export async function activeChats(db) {
  await ensureChats(db);
  return db.all("SELECT * FROM bot_chats WHERE active = 1 ORDER BY kind, title, chat_id");
}

/** Bot qo'shildi/chiqarildi (my_chat_member). Kanalda faqat administrator bo'lsa hisobga olinadi. */
export async function trackMembership(db, ev) {
  const m = ev.new_chat_member || {};
  const here = ev.chat.type === "channel"
    ? m.status === "administrator" && m.can_post_messages !== false
    : ["administrator", "member"].includes(m.status) || (m.status === "restricted" && m.is_member !== false);
  if (here) await saveChat(db, ev.chat, true);
  else await deactivateChat(db, ev.chat.id);
}

/** Guruhdan kelgan xabar: avval qo'shilgan guruhlar ham ro'yxatga tushadi. */
export async function trackGroupMessage(db, msg) {
  await ensureChats(db);
  if (msg.migrate_to_chat_id) return deactivateChat(db, msg.chat.id);
  if (msg.left_chat_member) return;
  const r = await db.one("SELECT active, title FROM bot_chats WHERE chat_id = ?", [String(msg.chat.id)]);
  if (!r || !Number(r.active) || r.title !== msg.chat.title) await saveChat(db, msg.chat, true);
}

/** Avval ulangan hamkor chatlar va asosiy kanalni ro'yxatga qo'shadi (mavjud yozuvga tegmaydi). */
export async function seedChats(ctx) {
  await ensureChats(ctx.db);
  await ctx.db.run(
    "INSERT OR IGNORE INTO bot_chats (chat_id, kind, title, username, active, updated_at) " +
    "SELECT chat_id, kind, title, username, 1, updated_at FROM partner_chats WHERE active = 1"
  ).catch(e => console.error("seedChats:", e.message));
  const main = ctx.cfg.CHANNEL_USERNAME;
  const has = await ctx.db.one("SELECT chat_id FROM bot_chats WHERE LOWER(username) = ?", [String(main || "").replace(/^@/, "").toLowerCase()]);
  if (main && !has) {
    try { await saveChat(ctx.db, await ctx.tg.getChat(main), true); }
    catch (e) { console.error("seedChats main:", e.message); }
  }
}
