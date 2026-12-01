// Xavfsizlik yordamchilari: vaqt bo'yicha o'zgarmas taqqoslash, update takrorlanishini to'sish, tezlik cheklovi.

/** Ikki satrni vaqtga bog'liq bo'lmagan tarzda solishtiradi (timing attack'dan himoya). */
export function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a ?? ""));
  const y = new TextEncoder().encode(String(b ?? ""));
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

/** Update ID bo'yicha takrorlanishni aniqlaydi. true = yangi (ishlash kerak). */
export async function claimUpdate(db, updateId) {
  if (!Number.isFinite(Number(updateId))) return true;
  const now = Math.floor(Date.now() / 1000);
  try {
    const n = await db.run(
      "INSERT INTO seen_updates (update_id, ts) VALUES (?, ?) ON CONFLICT (update_id) DO NOTHING",
      [Number(updateId), now]
    );
    // ~1% hollarda eski yozuvlarni tozalaymiz
    if (Math.random() < 0.01) await db.run("DELETE FROM seen_updates WHERE ts < ?", [now - 86400]);
    return n > 0;
  } catch {
    return true; // baza xatosi botni to'xtatib qo'ymasin
  }
}

// Bitta isolate ichida tezkor spam'ni to'sadi (D1'ga murojaat qilmaydi).
const BUCKET = new Map();
const BURST = 8;          // 8 ta xabar
const WINDOW_MS = 10_000; // 10 soniyada

export function floodLimited(uid, now = Date.now()) {
  const key = String(uid);
  const arr = (BUCKET.get(key) || []).filter(t => now - t < WINDOW_MS);
  arr.push(now);
  BUCKET.set(key, arr);
  if (BUCKET.size > 5000) {
    for (const [k, v] of BUCKET) if (!v.length || now - v[v.length - 1] > WINDOW_MS) BUCKET.delete(k);
  }
  return arr.length > BURST;
}

export function resetFlood() { BUCKET.clear(); }

/** Telegram callback_data uchun oddiy tekshiruv (64 bayt chegarasi, g'alati belgilarsiz). */
export function sanitizeCallback(data) {
  const s = String(data || "");
  return s.length <= 64 && /^[\w:.\-]+$/.test(s) ? s : "";
}
