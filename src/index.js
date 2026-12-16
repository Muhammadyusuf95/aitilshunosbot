import { getConfig } from "./config.js";
import { Database } from "./db.js";
import { TelegramClient } from "./telegram.js";
import { BotContext } from "./context.js";
import { handleUpdate } from "./router.js";
import { runScheduled } from "./cron.js";
import { refreshBanks } from "./bank_store.js";
import { safeEqual, claimUpdate } from "./guard.js";
import { publicStats } from "./stats.js";
import { landingHtml } from "./landing.js";
import { COMMANDS, GROUP_COMMANDS, ADMIN_GROUP_COMMANDS, DESCRIPTION } from "./profile.js";
export { QuizRoom } from "./quiz_room.js";
export { ContestRunner } from "./contest_runner.js";
export { PartnerRunner } from "./partner_runner.js";

const MAX_BODY = 256 * 1024; // webhook tanasi uchun yuqori chegara

function makeCtx(env) {
  const cfg = getConfig(env);
  return new BotContext(env, cfg, new Database(env.DB), new TelegramClient(cfg.TELEGRAM_TOKEN));
}

const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};

export default {
  async fetch(request, env, execCtx) {
    const url = new URL(request.url);
    const ctx = makeCtx(env);

    // Ommaviy sahifalar (a'zolar soni hammaga ko'rinadi)
    if (request.method === "GET" && url.pathname === "/") {
      const st = await publicStats(ctx).catch(() => ({ users: 0, channel: 0, tests: 0, questions: 0 }));
      return new Response(landingHtml(ctx.cfg, st), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", ...SEC_HEADERS },
      });
    }
    if (request.method === "GET" && url.pathname === "/api/stats") {
      const st = await publicStats(ctx).catch(() => null);
      if (!st) return Response.json({ ok: false }, { status: 503 });
      return Response.json(
        { ok: true, users: st.users, channel: st.channel, tests: st.tests, questions: st.questions, updated: st.updated },
        { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } }
      );
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, version: ctx.cfg.BOT_VERSION });
    }

    // Webhook'ni sozlash — faqat maxfiy kalit bilan (kalit yo'q bo'lsa butunlay yopiq)
    if (request.method === "GET" && url.pathname === "/set-webhook") {
      if (!env.WEBHOOK_SECRET || !safeEqual(url.searchParams.get("secret"), env.WEBHOOK_SECRET)) {
        return new Response("Forbidden", { status: 403 });
      }
      const target = `${url.origin}/webhook`;
      const res = await ctx.tg.call("setWebhook", {
        url: target,
        allowed_updates: ["message", "callback_query", "poll_answer", "my_chat_member", "inline_query"],
        drop_pending_updates: false,
        secret_token: env.WEBHOOK_SECRET,
        max_connections: 40,
      });
      const extra = {};
      try { extra.commands = await ctx.tg.setMyCommands(COMMANDS); } catch (e) { extra.commands = e.message; }
      try { extra.description = await ctx.tg.setMyDescription(DESCRIPTION); } catch (e) { extra.description = e.message; }
      try {
        await ctx.tg.setMyCommands(GROUP_COMMANDS, undefined, { type: "all_group_chats" });
        await ctx.tg.setMyCommands(ADMIN_GROUP_COMMANDS, undefined, { type: "all_chat_administrators" });
        extra.group_commands = true;
      } catch (e) { extra.group_commands = e.message; }
      return Response.json({ ok: true, webhook: target, telegram: res, profile: extra });
    }

    if (request.method === "POST" && url.pathname === "/webhook") {
      // Maxfiy kalit majburiy: sozlanmagan bo'lsa webhook ishlamaydi (fail-closed)
      if (!env.WEBHOOK_SECRET) return new Response("Webhook secret not configured", { status: 503 });
      if (!safeEqual(request.headers.get("X-Telegram-Bot-Api-Secret-Token"), env.WEBHOOK_SECRET)) {
        return new Response("Unauthorized", { status: 401 });
      }
      const len = Number(request.headers.get("Content-Length") || 0);
      if (len > MAX_BODY) return new Response("Too large", { status: 413 });
      const update = await request.json().catch(() => null);
      if (update && typeof update === "object") {
        execCtx.waitUntil((async () => {
          try {
            await ctx.db.ensureSchema().catch(e => console.error("ensureSchema:", e.message));
            if (!await claimUpdate(ctx.db, update.update_id)) return; // takroriy update
            await refreshBanks(ctx.db); // D1 dagi qo'shimcha savollar (45 soniyada bir marta tekshiriladi)
            await handleUpdate(ctx, update);
          } catch (err) {
            console.error("Update error:", err);
            await ctx.reportError(err, update).catch(() => {});
          }
        })());
      }
      return new Response("OK");
    }

    return new Response("Not found", { status: 404, headers: SEC_HEADERS });
  },

  async scheduled(event, env, execCtx) {
    const ctx = makeCtx(env);
    execCtx.waitUntil(runScheduled(ctx, event.cron).catch(err => console.error("Cron error:", err)));
  },
};
