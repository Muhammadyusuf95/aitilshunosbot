export function getConfig(env) {
  const num = (val, def) => {
    const n = Number(val);
    return Number.isFinite(n) && val !== undefined && val !== "" ? n : def;
  };
  return {
    TELEGRAM_TOKEN: env.TELEGRAM_TOKEN || env.BOT_TOKEN || "",
    ADMIN_ID: String(env.ADMIN_ID || ""),
    CHANNEL_USERNAME: env.CHANNEL_USERNAME || "@onatilidanyordam",
    CHANNEL_URL: env.CHANNEL_URL || "https://t.me/onatilidanyordam",
    BOT_USERNAME: env.BOT_USERNAME || "aitilshunosbot",
    PUBLIC_URL: (env.PUBLIC_URL || "").replace(/\/+$/, ""),
    MIN_PLAYERS: num(env.MIN_PLAYERS, 2),
    LOBBY_TTL_SEC: num(env.LOBBY_TTL_SEC, 900),
    QUIZ_PAUSE_MAX_MIN: num(env.QUIZ_PAUSE_MAX_MIN, 60),
    LAST_LOBBY_MIN: num(env.LAST_LOBBY_MIN, 60),
    BOT_TZ: env.BOT_TZ || "Asia/Tashkent",
    BOT_VERSION: env.BOT_VERSION || "v15.3-cf",
    WEEKLY_PRIZE: env.WEEKLY_PRIZE || "",
    // Ommaviy son: "total" (standart) — jami foydalanuvchilar; "active" — faqat hozir faollar
    PUBLIC_USERS_MODE: env.PUBLIC_USERS_MODE === "active" ? "active" : "total",
    // Botni qayta yoqqan foydalanuvchiga «qaytganingiz bilan» xabari (o'chirish: WELCOME_BACK = «0»)
    WELCOME_BACK: env.WELCOME_BACK !== "0",
  };
}

export function tashkentDate(offsetDays = 0) {
  const now = new Date(Date.now() + 5 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return now.toISOString().slice(0, 10);
}

/** Toshkent oyi: "2026-12" (offset — oylar siljishi). */
export function tashkentMonth(offsetMonths = 0) {
  const d = tashkentNow();
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + offsetMonths;
  const dt = new Date(Date.UTC(y, m, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12-02" -> "02.12.2026" */
export function fmtDay(day) {
  const [y, m, d] = String(day).split("-");
  return `${d}.${m}.${y}`;
}

const MONTHS_UZ = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];

/** "2026-12" -> "Dekabr 2026" */
export function monthLabel(month) {
  const [y, m] = String(month).split("-").map(Number);
  return `${MONTHS_UZ[(m || 1) - 1]} ${y}`;
}

/** Toshkent bo'yicha hozirgi vaqt "HH:MM" (cron va musobaqa oynalari uchun). */
export function nowHHMM(now = tashkentNow()) {
  return `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
}

export function tashkentNow() {
  return new Date(Date.now() + 5 * 3600 * 1000);
}

export function utcNowStr() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}
