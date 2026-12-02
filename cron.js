import { tashkentDate, tashkentNow, nowHHMM } from "./config.js";
import { card } from "./textfmt.js";
import { processJobs, enqueueReminder, enqueueQuizAlert } from "./jobs.js";
import { publicStats, shortDescription, fmtNum } from "./stats.js";
import {
  once, postDailyPoll, pollTick, postSlotAnnouncement, postDailyResults, maybeAnnounceMonth,
} from "./channel.js";
import { CONTESTS, CONTEST_KINDS, RESULTS_AT } from "./contest.js";

const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];

/** wrangler.toml'dagi ikkinchi trigger bilan bir xil bo'lishi shart (har daqiqa, 14:00–14:59 UTC = 19:00–19:59 Toshkent). */
export const POLL_CRON = "* 14 * * *";

const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** hhmm shu daqiqadan boshlab `span` daqiqa ichida bo'lsa true (bitta tick o'tib ketsa ham e'lon qoldirilmaydi). */
export function inWindow(hhmm, start, span = 10) {
  const d = mins(hhmm) - mins(start);
  return d >= 0 && d < span;
}

// Trigger'lar:
//  1) har daqiqa (asosiy): ommaviy xabar navbati + soatlik jadval (Toshkent vaqti bilan kod ichida)
//  2) POLL_CRON: kechki aralash testning har daqiqadagi poll'i (alohida so'rovlar chegarasi uchun)
export async function runScheduled(ctx, cronExpr) {
  const now = tashkentNow();
  const hhmm = nowHHMM(now);
  const today = tashkentDate();

  if (cronExpr === POLL_CRON) {
    await pollTick(ctx, today, hhmm).catch(e => console.error("pollTick:", e));
    return;
  }

  // 1) Navbatdagi ommaviy xabarlarni bo'lak-bo'lak yuborish
  await processJobs(ctx).catch(e => console.error("jobs:", e));

  // 2) 06:00 — ommaviy statistika, bot tavsifi va yutuq (milestone) e'loni
  if (inWindow(hhmm, "06:00", 30)) await dailyStats(ctx, today).catch(e => console.error("stats:", e));

  // 3) 07:30 — kanalga Kun savoli (quiz-poll)
  if (inWindow(hhmm, "07:30", 30) && await once(ctx, "cron:daily_ch", today)) {
    await postDailyPoll(ctx, today).catch(e => console.error("daily poll:", e));
  }

  // 4) 18:00 — eslatmalar (navbatga qo'yiladi)
  if (inWindow(hhmm, "18:00", 30) && await once(ctx, "cron:remind", today)) {
    await enqueueReminder(ctx, [tashkentDate(-1), tashkentDate(-2)]).catch(e => console.error("remind:", e));
  }

  // 5) 19:30 / 20:00 / 21:00 — musobaqa boshlandi: kanalga havolali post + yoqilgan foydalanuvchilarga eslatma
  for (const kind of CONTEST_KINDS) {
    const def = CONTESTS[kind];
    if (inWindow(hhmm, def.slot, 10) && await once(ctx, "cron:slot", `${today}_${kind}`)) {
      await postSlotAnnouncement(ctx, kind, today).catch(e => console.error("slot post:", e));
      await enqueueQuizAlert(ctx, kind).catch(e => console.error("slot alert:", e));
    }
  }

  // 6) 23:10 — kunlik natijalar kanalga (TOP-3 ga bonus)
  if (inWindow(hhmm, RESULTS_AT, 50) && await once(ctx, "cron:day_results", today)) {
    await postDailyResults(ctx, today).catch(e => console.error("day results:", e));
  }

  // 7) Oy oxiri: umumiy reyting kanalda e'lon qilinadi
  await maybeAnnounceMonth(ctx, today, hhmm).catch(e => console.error("month:", e));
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
