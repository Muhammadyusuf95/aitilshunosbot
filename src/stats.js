// Ommaviy statistika: a'zolar soni hamma uchun ko'rinadi (start xabari, /stats, bosh sahifa, bot tavsifi).
import { totalCount } from "./bank.js";
import { utcNowStr } from "./config.js";

const CACHE_SEC = 600; // 10 daqiqa

/** 12345 -> "12 345" */
export function fmtNum(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
}

/** 1250 -> "1,2 ming", 3400000 -> "3,4 mln" (qisqa ko'rinish) */
export function fmtShort(n) {
  n = Number(n) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",").replace(",0", "")} mln`;
  if (n >= 10_000) return `${Math.round(n / 1000)} ming`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1).replace(".", ",").replace(",0", "")} ming`;
  return String(Math.round(n));
}

/**
 * Statistika: bot foydalanuvchilari (D1) + kanal a'zolari (Telegram).
 * Natija D1 `kv` jadvalida 10 daqiqa keshlanadi — Telegram va bazaga ortiqcha yuk tushmaydi.
 */
export async function publicStats(ctx, force = false) {
  const now = Math.floor(Date.now() / 1000);
  if (!force) {
    try {
      const raw = await ctx.db.kvGet("stats:cache", "");
      if (raw) {
        const c = JSON.parse(raw);
        if (now - Number(c.at || 0) < CACHE_SEC) return c;
      }
    } catch {}
  }
  const counts = await ctx.db.publicCounts();
  let channel = 0;
  if (ctx.cfg.CHANNEL_USERNAME) {
    try { channel = Number(await ctx.tg.getChatMemberCount(ctx.cfg.CHANNEL_USERNAME)) || 0; } catch {}
  }
  const out = {
    users: counts.users,
    weekly: counts.weekly,
    tests: counts.tests,
    answers: counts.answers,
    channel,
    questions: totalCount(),
    at: now,
    updated: utcNowStr(),
  };
  try { await ctx.db.kvSet("stats:cache", JSON.stringify(out)); } catch {}
  return out;
}

/** Start xabari va /stats uchun bir qatorlik ijtimoiy dalil. */
export function socialProofLine(st) {
  if (!st || !st.users) return "";
  return `👥 <b>${fmtNum(st.users)}</b> kishi allaqachon o'rganmoqda`;
}

/** Telegram profilidagi qisqa tavsif (120 belgigacha). */
export function shortDescription(st) {
  const base = "O'zbek tili va adabiyoti: testlar, esse, BMB, milliy sertifikat";
  const line = st && st.users ? `👥 ${fmtShort(st.users)} a'zo · ` : "";
  return (line + base).slice(0, 120);
}
