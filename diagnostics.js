// Admin uchun kanal va jadval diagnostikasi: nima ishlamayotganini bir qarashda ko'rsatadi.
import { esc, card } from "./textfmt.js";
import { tashkentDate, nowHHMM, fmtDay } from "./config.js";
import { CONTEST_KINDS, CONTESTS } from "./contest.js";

export async function lastErrText(ctx) {
  try {
    const e = JSON.parse(await ctx.db.kvGet("err:last", "null") || "null");
    if (!e) return "Xato yozuvlari yo'q.";
    return `Oxirgi xato (${esc(e.t)}):\n<b>${esc(e.tag)}</b>: <code>${esc(e.msg)}</code>`;
  } catch { return "Xato yozuvini o'qib bo'lmadi."; }
}

async function tableOk(db, name) {
  try { await db.one(`SELECT 1 AS x FROM ${name} LIMIT 1`); return true; } catch { return false; }
}

export async function buildDiagnostics(ctx) {
  const lines = [];
  const day = tashkentDate();

  // 1) Cron "yurak urishi"
  const last = Number(await ctx.db.kvGet("cron:last", 0)) || 0;
  if (!last) lines.push("❌ <b>Cron:</b> hali bir marta ham ishlamagan. Cloudflare → Worker → Settings → Triggers bo'limida <code>* * * * *</code> borligini tekshiring.");
  else {
    const age = Math.round((Date.now() - last) / 1000);
    lines.push(age <= 150 ? `✅ <b>Cron:</b> ishlayapti (oxirgi ishga tushish ${age} soniya oldin)` : `⚠️ <b>Cron:</b> oxirgi marta ${Math.round(age / 60)} daqiqa oldin ishlagan`);
  }

  // 2) Jadvallar
  const tables = ["contests", "contest_results", "monthly_points", "monthly_invites", "lesson_views"];
  const bad = [];
  for (const t of tables) if (!await tableOk(ctx.db, t)) bad.push(t);
  lines.push(bad.length ? `❌ <b>Baza:</b> jadval yo'q: ${bad.join(", ")} (schema.sql ishga tushirilmagan)` : "✅ <b>Baza:</b> yangi jadvallar mavjud");

  // 3) Kanal va botning huquqlari
  const channel = ctx.cfg.CHANNEL_USERNAME;
  if (!channel) lines.push("❌ <b>Kanal:</b> CHANNEL_USERNAME sozlanmagan");
  else {
    try {
      const me = await ctx.tg.call("getMe", {});
      const m = await ctx.tg.call("getChatMember", { chat_id: channel, user_id: me.id });
      const post = m.status === "creator" || m.can_post_messages;
      lines.push(`${m.status === "administrator" || m.status === "creator" ? "✅" : "❌"} <b>Kanal ${esc(channel)}:</b> bot holati — ${esc(m.status)}`);
      lines.push(`${post ? "✅" : "❌"} Xabar yuborish huquqi: ${post ? "bor" : "YO'Q (kanal adminlarida botga «Post messages» ni yoqing)"}`);
      if (m.status === "administrator") {
        lines.push(`${m.can_pin_messages ? "✅" : "⚠️"} Mahkamlash: ${m.can_pin_messages ? "bor" : "yo'q"} · ${m.can_change_info ? "✅" : "⚠️"} Ma'lumotni o'zgartirish: ${m.can_change_info ? "bor" : "yo'q"}`);
      }
    } catch (e) {
      lines.push(`❌ <b>Kanal ${esc(channel)}:</b> tekshirib bo'lmadi — <code>${esc(String(e.message).slice(0, 160))}</code>`);
    }
  }

  // 4) Bugungi jadval holati
  const st = [];
  st.push(`Kun savoli: ${(await ctx.db.kvGet("cron:daily_ch")) === day ? "✅ yuborilgan" : "—"}`);
  try {
    const p = JSON.parse((await ctx.db.kvGet(`chpoll:${day}`, "{}")) || "{}");
    st.push(`Aralash test: ${p.next || 0}/10 poll${p.announced ? " · havolali post ✅" : ""}`);
  } catch { /* e'tiborsiz */ }
  for (const k of CONTEST_KINDS) {
    st.push(`${CONTESTS[k].label} (${CONTESTS[k].slot}): ${(await ctx.db.kvGet(`cron:slot:${k}`)) === day ? "✅ e'lon qilingan" : "—"}`);
  }
  lines.push(`\n<b>📅 Bugun (${fmtDay(day)}, hozir ${nowHHMM()}):</b>\n${st.map(x => `• ${x}`).join("\n")}`);
  lines.push(`\n${await lastErrText(ctx)}`);

  return card("🩺 Kanal diagnostikasi", "Jadval, baza va kanal huquqlari", lines.join("\n"));
}
