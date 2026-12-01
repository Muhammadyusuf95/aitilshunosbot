// Test yordamchisi: node:sqlite asosidagi D1 imitatsiyasi va soxta Telegram mijozi.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { Database } from "../src/db.js";
import { BotContext } from "../src/context.js";
import { getConfig } from "../src/config.js";

export function makeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const wrap = (sql) => {
    let params = [];
    const st = {
      bind(...p) { params = p; return st; },
      async first() { return sqlite.prepare(sql).get(...params) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...params) }; },
      async run() {
        const r = sqlite.prepare(sql).run(...params);
        return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      },
      _sql: sql, _params: () => params,
    };
    return st;
  };
  return {
    prepare: wrap,
    async batch(stmts) { for (const s of stmts) await s.run(); return []; },
    raw: sqlite,
  };
}

export function makeCtx(overrides = {}) {
  const d1 = makeD1();
  const sent = [];
  const tg = {
    async sendHtml(chat, text, markup) { sent.push({ chat, text, markup }); return { message_id: sent.length }; },
    async editHtml(chat, mid, text, markup) { sent.push({ chat, text, markup, edit: mid }); },
    async answerCallback() {},
    async deleteMessage() {},
    async getChatMember() { return { status: "member" }; },
    async getChatMemberCount() { return 1234; },
    async setMyShortDescription() {},
    async answerInlineQuery(id, results) { sent.push({ inline: true, results }); },
    async sendPoll() { return { message_id: 1, poll: { id: "p1" } }; },
    async call() { return {}; },
    async sendChatAction() {},
    ...overrides.tg,
  };
  const cfg = getConfig({ ADMIN_ID: "1", BOT_USERNAME: "testbot", CHANNEL_USERNAME: "@ch", CHANNEL_URL: "https://t.me/ch" });
  const ctx = new BotContext({}, cfg, new Database(d1), tg);
  return { ctx, sent, d1 };
}

export const priv = (id, text, extra = {}) => ({
  update_id: Math.floor(Math.random() * 1e9),
  message: { message_id: 1, from: { id, first_name: "Ali", username: "ali" }, chat: { id, type: "private" }, text, ...extra },
});
export const cb = (id, data) => ({
  update_id: Math.floor(Math.random() * 1e9),
  callback_query: { id: "c1", from: { id, first_name: "Ali" }, data, message: { message_id: 5, chat: { id, type: "private" } } },
});
