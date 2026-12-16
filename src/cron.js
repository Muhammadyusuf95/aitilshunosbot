import { tashkentDate, tashkentNow, nowHHMM } from "./config.js";
import { refreshBanks } from "./bank_store.js";
import { card, esc } from "./textfmt.js";
import { processJobs, enqueueReminder, enqueueQuizAlert } from "./jobs.js";
import { publicStats, shortDescription, fmtNum, refreshProfileCounter } from "./stats.js";
import { DESCRIPTION } from "./profile.js";
import {
  once, logErr, postDailyPoll, pollTick, postSlotAnnouncement, postDailyResults, maybeAnnounceMonth,
} from "./channel.js";
import { CONTESTS, CONTEST_KINDS, RESULTS_AT, MIX } from "./contest.js";
import { postPartnerDaily } from "./handlers/partner.js";

const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];

const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** hhmm shu daqiqadan boshlab `span` daqiqa ichida bo'lsa true (bitta tick o'tib ketsa ham e'lon qoldirilmaydi). */
export function inWindow(hhmm, start, span = 10) {
  const d = mins(hhmm) - mins(start);
  return d >= 0 && d < span;
}

// Bitta cron trigger har daqiqa ishlaydi (Cloudflare bepul tarifida 5 tagacha trigger ruxsat etiladi — bittasi yetarli).
// Vaqt jadvali Toshkent vaqti bilan kod ichida belgilanadi.
export async function runScheduled(ctx, _cronExpr) {
  const now = tashkentNow();
  const hhmm = nowHHMM(now);
  const dow = now.getUTCDay();
  const today = tashkentDate();

  await ctx.db.ensureSchema().catch(e => logErr(ctx, "schema", e));
  await refreshBanks(ctx.db, true); // kanal/musobaqa savollari D1 dagi yangi savollarni ham ko'rsin
  // Tizim "yurak urishi": admin diagnostikada cron ishlayotganini ko'radi
  await ctx.db.kvSet("cron:last", Date.now()).catch(() => {});

  // 1) 19:00–19:29 — kechki aralash test: har daqiqada bitta quiz-poll (so'rovlar chegarasi uchun shu daqiqada ommaviy navbat kutadi)
  let busy = false;
  if (hhmm >= MIX.slot && hhmm < "19:30") {
    try {
      const r = await pollTick(ctx, today, hhmm);
      busy = r === "poll" || r === "program";
    } catch (e) { await logErr(ctx, "pollTick", e); }
  }

  // 2) Navbatdagi ommaviy xabarlarni bo'lak-bo'lak yuborish
  if (!busy) await processJobs(ctx).catch(e => logErr(ctx, "jobs", e));

  // 3) 06:00 — ommaviy statistika, bot tavsifi va yutuq (milestone) e'loni
  if (inWindow(hhmm, "06:00", 30)) await dailyStats(ctx, today).catch(e => logErr(ctx, "stats", e));

  // 3b) Har 30 daqiqada — bot profilidagi jonli foydalanuvchilar soni (kanal a'zolari soni kabi)
  await refreshProfileCounter(ctx, DESCRIPTION).catch(e => logErr(ctx, "profile counter", e));

  // 4) 07:30 — kanalga Kun savoli (quiz-poll)
  if (inWindow(hhmm, "07:30", 30) && await once(ctx, "cron:daily_ch", today)) {
    const ok = await postDailyPoll(ctx, today).catch(e => { logErr(ctx, "daily poll", e); return false; });
    if (!ok) await ctx.db.kvSet("cron:daily_ch", "retry").catch(() => {}); // keyingi daqiqada qayta uriniladi
  }

  // 4b) 08:00–12:00 — hamkor kanal/guruhlarga Kun savoli (har tickda bir nechtadan: yuklama tekis taqsimlanadi)
  if (inWindow(hhmm, "08:00", 240)) await postPartnerDaily(ctx, today, 6).catch(e => logErr(ctx, "partner daily", e));

  // 4c) 03:00 — hamkor guruhlarning eski poll/javoblarini tozalash (reyting uchun joriy va o'tgan oy yetarli)
  if (inWindow(hhmm, "03:00", 30) && await once(ctx, "cron:partner_gc", today)) {
    await ctx.db.partnerPurge(tashkentDate(-70)).catch(e => logErr(ctx, "partner gc", e));
  }

  // 5) 18:00 — eslatmalar (navbatga qo'yiladi)
  if (inWindow(hhmm, "18:00", 30) && await once(ctx, "cron:remind", today)) {
    await enqueueReminder(ctx, [tashkentDate(-1), tashkentDate(-2)]).catch(e => logErr(ctx, "remind", e));
  }

  // 6) Yakshanba 18:45 — haftalik g'oliblar
  if (dow === 0 && inWindow(hhmm, "18:45", 10) && await once(ctx, "cron:weekly", `wk_${today}`)) {
    await announceWeekly(ctx).catch(e => logErr(ctx, "weekly", e));
  }

  // 7) 19:30 / 20:00 / 21:00 — musobaqa boshlandi: kanalga havolali post + yoqilgan foydalanuvchilarga eslatma
  for (const kind of CONTEST_KINDS) {
    const def = CONTESTS[kind];
    if (inWindow(hhmm, def.slot, 10) && await once(ctx, `cron:slot:${kind}`, today)) {
      await postSlotAnnouncement(ctx, kind, today).catch(e => logErr(ctx, `slot ${kind}`, e));
      await enqueueQuizAlert(ctx, kind).catch(e => logErr(ctx, "slot alert", e));
    }
  }

  // 8) 20:30 — kechki mashq eslatmasi (avvalgidek, yoqib qo'ygan foydalanuvchilarga)
  if (inWindow(hhmm, "20:30", 10) && await once(ctx, "cron:qalert", `${today}_20:30`)) {
    await enqueueQuizAlert(ctx, null, "20:30").catch(e => logErr(ctx, "qalert", e));
  }

  // 9) 23:10 — kunlik natijalar kanalga (TOP-3 ga bonus)
  if (inWindow(hhmm, RESULTS_AT, 50) && await once(ctx, "cron:day_results", today)) {
    await postDailyResults(ctx, today).catch(e => logErr(ctx, "day results", e));
  }

  // 10) Oy oxiri: umumiy reyting kanalda e'lon qilinadi
  await maybeAnnounceMonth(ctx, today, hhmm).catch(e => logErr(ctx, "month", e));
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
