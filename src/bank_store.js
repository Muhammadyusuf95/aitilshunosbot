// 🗄 Savollar ombori (D1): fayl hajmi (2 MB) chegarasidan qutulish uchun.
// Savollar `bank_questions` jadvalida saqlanadi va fayldagi savollarga QO'SHILADI (takrorlar bir marta hisoblanadi).
// Uch baza: "baza" (asosiy), "milliy" (Milliy sertifikat), "attest" (Attestatsiya).
//
// Ish tartibi:
//  1) Har bir update boshida refreshBanks() chaqiriladi. U 45 soniyada bir marta jadvalning "imzosi"ni (eng katta pk + bank:ver)
//     tekshiradi — bitta arzon so'rov. O'zgarish bo'lsa, faqat yangi qatorlarni o'qiydi (tahrir/o'chirishda — hammasini).
//  2) Yangi savollar xotiradagi hovuzlarga (bank.js / milliy_bank.js / attest_bank.js) qo'shiladi.
//  3) Jadval o'zi yaratiladi (CREATE TABLE IF NOT EXISTS) — qo'lda hech narsa qilish shart emas.
import { buildPool, questionKey, setMainExtra, mainBaseList } from "./bank.js";
import { setMilliyExtra, milliyBaseList } from "./milliy_bank.js";
import { setAttestExtra, attestBaseList } from "./attest_bank.js";

export const BANKS = {
  baza: { label: "📚 Asosiy baza", flag: false, set: setMainExtra, base: mainBaseList },
  milliy: { label: "🎓 Milliy sertifikat", flag: true, set: setMilliyExtra, base: milliyBaseList },
  attest: { label: "👩‍🏫 Attestatsiya", flag: true, set: setAttestExtra, base: attestBaseList },
};

const ALIASES = {
  baza: "baza", asosiy: "baza", main: "baza", grammatika: "baza",
  milliy: "milliy", sertifikat: "milliy", milliysertifikat: "milliy",
  attest: "attest", attestatsiya: "attest", attestatsiyaa: "attest",
};

/** Foydalanuvchi yozgan nomni ichki nomga aylantiradi (yoki null). */
export function bankName(raw) {
  const k = String(raw || "").toLowerCase().replace(/[^a-z]/g, "");
  return ALIASES[k] || null;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS bank_questions (
    pk INTEGER PRIMARY KEY AUTOINCREMENT,
    baza TEXT NOT NULL,
    qk TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at INTEGER,
    UNIQUE (baza, qk)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bq_baza ON bank_questions(baza)`,
];

export async function ensureBankTable(db) {
  if (globalThis.__aitBankTable) return;
  for (const sql of DDL) await db.run(sql);
  globalThis.__aitBankTable = true;
}

// ===== Xotira keshi =====
const CHECK_MS = 45_000;
const PAGE = 500;
let state = { checked: 0, lastMax: 0, ver: "", ready: false };
const extra = { baza: [], milliy: [], attest: [] };

/** Faqat testlar uchun. */
export function _resetBankStore() {
  state = { checked: 0, lastMax: 0, ver: "", ready: false };
  for (const k of Object.keys(extra)) extra[k] = [];
  for (const b of Object.values(BANKS)) b.set([]);
  globalThis.__aitBankTable = false;
}

export function extraCounts() {
  return { baza: extra.baza.length, milliy: extra.milliy.length, attest: extra.attest.length };
}

/**
 * D1 dagi o'zgarishlarni hovuzlarga qo'shadi. Xatolik bo'lsa — jim o'tadi (bot fayldagi savollar bilan ishlayveradi).
 * force=true: kutmasdan darhol tekshiradi. Qaytaradi: hovuzlar yangilandimi.
 */
export async function refreshBanks(db, force = false) {
  const now = Date.now();
  if (!force && now - state.checked < CHECK_MS) return false;
  state.checked = now;
  try {
    await ensureBankTable(db);
    const sig = await db.one(
      "SELECT (SELECT COALESCE(MAX(pk), 0) FROM bank_questions) AS m, (SELECT v FROM kv WHERE k = 'bank:ver') AS v"
    );
    const max = Number(sig?.m || 0);
    const ver = String(sig?.v ?? "");
    if (state.ready && max === state.lastMax && ver === state.ver) return false;

    const full = !state.ready || ver !== state.ver || max < state.lastMax;
    if (full) for (const k of Object.keys(extra)) extra[k] = [];
    const dirty = new Set(full ? Object.keys(extra) : []);

    let from = full ? 0 : state.lastMax;
    for (;;) {
      const rows = await db.all(
        "SELECT pk, baza, data FROM bank_questions WHERE pk > ? ORDER BY pk LIMIT ?",
        [from, PAGE]
      );
      for (const r of rows) {
        from = Number(r.pk);
        if (!extra[r.baza]) continue;
        try { extra[r.baza].push(JSON.parse(r.data)); dirty.add(r.baza); } catch { /* buzilgan qator — o'tkazib yuboriladi */ }
      }
      if (rows.length < PAGE) break;
    }

    for (const name of dirty) BANKS[name].set(extra[name]);
    state = { checked: now, lastMax: Math.max(max, from), ver, ready: true };
    return true;
  } catch (e) {
    console.error("refreshBanks:", e?.message || e);
    return false;
  }
}

/** Tahrir/o'chirishdan keyin barcha nusxalar to'liq qayta o'qishi uchun. */
export async function bumpBankVersion(db) {
  await db.kvSet("bank:ver", String(Date.now()));
}

// ===== Savolni saqlanadigan ko'rinishga keltirish =====

/** Tekshirilgan savolni (buildPool chiqishi) qayta tekshirilganda o'zgarmaydigan xom ko'rinishga qaytaradi. */
export function toRaw(q) {
  const base = { question: q.question, explanation: q.explanation || "", bolim: q.bolim || "Umumiy" };
  if (q.parcha) base.parcha = q.parcha;
  if (q.type === "text") return { type: "open", ...base, answer: q.answer };
  return { ...base, options: q.options, correct_option_id: q.correct_option_id };
}

/**
 * Xom ro'yxatni tekshiradi va takrorlarsiz [{ qk, data }] qaytaradi.
 * Bank qoidalari: milliy/attest — 6 tagacha variant va ochiq savollar, asosiy baza — A–D.
 */
export function normalizeList(list, bank) {
  const cfg = BANKS[bank];
  const pool = buildPool(Array.isArray(list) ? list : { tests: [] }, cfg.flag);
  const rows = pool.all.map(v => ({ qk: questionKey(v), data: JSON.stringify(toRaw(v)) }));
  return { rows, valid: pool.all.length };
}

// ===== D1 ga yozish =====
const MAX_SQL_BYTES = 90_000;   // D1: bitta SQL matni 100 KB dan oshmasin
const MAX_STATEMENTS = 36;      // bitta chaqiruvdagi so'rovlar soni (bepul tarifdagi 50 ta chegaradan past)
const enc = new TextEncoder();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function buildInserts(bank, rows) {
  const head = "INSERT OR IGNORE INTO bank_questions (baza, qk, data, created_at) VALUES ";
  const out = [];
  let cur = [];
  let bytes = head.length;
  const flush = () => { if (cur.length) { out.push({ sql: head + cur.join(","), count: cur.length }); cur = []; bytes = head.length; } };
  for (const r of rows) {
    const part = `(${lit(bank)},${lit(r.qk)},${lit(r.data)},CAST(strftime('%s','now') AS INTEGER))`;
    const size = enc.encode(part).length + 1;
    if (cur.length && bytes + size > MAX_SQL_BYTES) flush();
    cur.push(part);
    bytes += size;
  }
  flush();
  return out;
}

export async function countRows(db, bank = null) {
  await ensureBankTable(db);
  const r = bank
    ? await db.one("SELECT COUNT(*) AS n FROM bank_questions WHERE baza = ?", [bank])
    : await db.one("SELECT COUNT(*) AS n FROM bank_questions");
  return Number(r?.n || 0);
}

/**
 * rows[from..] ni bo'laklab yozadi (bir chaqiruvda MAX_STATEMENTS tagacha so'rov).
 * Qaytaradi: { next (keyingi indeks), done, added (jadvalga haqiqatan qo'shilganlar) }.
 */
export async function insertRows(db, bank, rows, from = 0) {
  await ensureBankTable(db);
  const before = await countRows(db, bank);
  const take = buildInserts(bank, rows.slice(from)).slice(0, MAX_STATEMENTS);
  if (take.length) await db.db.batch(take.map(t => db.db.prepare(t.sql)));
  const consumed = take.reduce((n, t) => n + t.count, 0);
  const after = await countRows(db, bank);
  const next = from + consumed;
  return { next, done: next >= rows.length, added: Math.max(0, after - before), consumed };
}
