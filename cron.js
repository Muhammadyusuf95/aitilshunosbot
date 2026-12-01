import { tashkentDate, tashkentNow } from "./config.js";
import { dailyQuestion } from "./bank.js";
import { esc, card } from "./textfmt.js";
import { processJobs, enqueueReminder, enqueueQuizAlert } from "./jobs.js";
import { publicStats, shortDescription, fmtNum } from "./stats.js";

const LETTER = ["A", "B", "C", "D"];
const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];
const QUIZ_SLOTS = new Set(["19:30", "20:00", "20:30", "21:00"]);

// Bitta cron trigger har daqiqa ishlaydi (bepul tarifda 5 tagacha trigger ruxsat etiladi).
// Vaqt jadvali Toshkent vaqti bilan: kod ichida belgilanadi.
export async function runScheduled(ctx, _cronExpr) {
  const now = tashkentNow();
  const hhmm = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  const dow = now.getUTCDay();
  const today = tashkentDate();

  // 1) Navbatdagi ommaviy xabarlarni bo'lak-bo'lak yuborish
  await processJobs(ctx).catch(e => console.error("jobs:", e));

  // 2) 06:00 — ommaviy statistika, bot tavsifi va yutuq (milestone) e'loni
  if (hhmm === "06:00") await dailyStats(ctx, today).catch(e => console.error("stats:", e));

  // 3) 07:30 — kanalga Kun savoli
  if (hhmm === "07:30" && await once(ctx, "cron:daily_ch", today)) {
    await postDailyToChannel(ctx, today);
  }

  // 4) 18:00 — eslatmalar (navbatga qo'yiladi)
  if (hhmm === "18:00" && await once(ctx, "cron:remind", today)) {
    await enqueueReminder(ctx, [tashkentDate(-1), tashkentDate(-2)]);
  }

  // 5) Yakshanba 19:00 — haftalik g'oliblar
  if (dow === 0 && hhmm === "19:00" && await once(ctx, "cron:weekly", `wk_${today}`)) {
    await announceWeekly(ctx);
  }

  // 6) Kechki mashq eslatmalari
  if (QUIZ_SLOTS.has(hhmm) && await once(ctx, "cron:qalert", `${today}_${hhmm}`)) {
    await enqueueQuizAlert(ctx, hhmm);
  }
}

async function once(ctx, key, value) {
  if (await ctx.db.kvGet(key) === value) return false;
  await ctx.db.kvSet(key, value);
  return true;
}

async function dailyStats(ctx, today) {
  if (!await once(ctx, "cron:stats", today)) return;
  const st = await publicStats(ctx, true);
  try { await ctx.tg.setMyShortDescription(shortDescription(st)); } catch {}

  const last = Number(await ctx.db.kvGet("milestone:last", 0)) || 0;
  const reached = MILESTONES.filter(m => st.users >= m && m > last).pop();
  if (reached && ctx.cfg.CHANNEL_USERNAME) {
    await ctx.db.kvSet("milestone:last", reached);
    try {
      await ctx.tg.sendHtml(
        ctx.cfg.CHANNEL_USERNAME,
        card(
          "🎉 Yangi marra!",
          "AI Tilshunos jamoasi",
          `Botimiz <b>${fmtNum(reached)}</b> foydalanuvchiga yetdi! 🙌\nHar kuni bir qadam — til sari. Do'stlaringizni ham taklif qiling 👇`
        ),
        { inline_keyboard: [[{ text: "🚀 Botga o'tish", url: `https://t.me/${ctx.cfg.BOT_USERNAME}` }]] }
      );
    } catch {}
  }
}

async function postDailyToChannel(ctx, today) {
  const q = dailyQuestion(today);
  if (!q || !ctx.cfg.CHANNEL_USERNAME) return;
  const opts = q.options.map((o, i) => `<b>${LETTER[i]})</b> ${esc(o)}`).join("\n");
  const text = card(
    "📅 Kun savoli · " + today,
    esc(q.bolim || "Ona tili va adabiyot"),
    `${esc(q.question)}\n\n${opts}\n\n<i>Javobingizni tekshirish va XP olish uchun botga o'ting 👇</i>`
  );
  try {
    await ctx.tg.sendHtml(ctx.cfg.CHANNEL_USERNAME, text, {
      inline_keyboard: [[{ text: "🎯 Javob berish (+20 XP)", url: `https://t.me/${ctx.cfg.BOT_USERNAME}?start=daily` }]],
    });
  } catch (e) { console.error("daily channel:", e.message); }
}

async function announceWeekly(ctx) {
  const top = await ctx.db.leaderboard("week", 3);
  if (!top.length) return;
  const medals = ["🥇", "🥈", "🥉"];
  const lines = [];
  for (let i = 0; i < top.length; i++) {
    const r = top[i];
    await ctx.db.awardBadge(r.user_id, "weekly_winner");
    await ctx.db.addPoints(r.user_id, [100, 60, 40][i] || 30);
    lines.push(`${medals[i]} <b>${esc(r.name)}</b> — ${r.correct}/${r.total}`);
  }
  const prize = ctx.cfg.WEEKLY_PRIZE ? `\n\n🎁 Sovg'a: <b>${esc(ctx.cfg.WEEKLY_PRIZE)}</b>` : "";
  if (ctx.cfg.CHANNEL_USERNAME) {
    try {
      await ctx.tg.sendHtml(ctx.cfg.CHANNEL_USERNAME, card("🏆 Hafta g'oliblari e'lon qilindi!", `@${ctx.cfg.BOT_USERNAME}`, lines.join("\n") + prize));
    } catch {}
  }
}
