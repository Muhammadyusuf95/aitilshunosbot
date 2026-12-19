// 🔢 UO'K (UDK) aniqlash — "Universal o'nli klassifikatsiya, qisqartirilgan nashr" (Toshkent, 2023) jadvallari asosida.
// Hech qanday AI yo'q: indeks faqat qo'llanma jadvallaridagi yozuvlardan, foydalanuvchi tanlovi bilan quriladi.
// Ma'lumot: src/data/udk.json (scripts/build_udk.mjs bilan qo'llanma PDF'dan tayyorlangan).
import UDK from "../data/udk.json";
import { esc, card } from "../textfmt.js";
import { btn, researchMenu } from "../keyboards.js";
import { cyrillicToLatin, newToLatin } from "../translit.js";

// ---------- jadvallar ----------
// Qator: [kod, matn, ota, bayroqlar(1=guruh,2=maxsus aniqlovchi,4=yashirin), bet, ownerIdx, qo'shimcha(suf), izoh]
const T = { m: UDK.m, l: UDK.l, f: UDK.f, e: UDK.e, p: UDK.p, t: UDK.t, k: UDK.k, s: UDK.ls };
const SLOT_TBL = { m: "m", r: "m", a: "m", l: "l", s: "s", f: "f", e: "e", p: "p", t: "t", k: "k" };
const SLOT_TITLE = {
  m: "Asosiy mavzu (asosiy jadval)",
  r: "Ikkinchi mavzu (: nisbat belgisi)",
  a: "Aspekt (maxsus aniqlovchi)",
  l: "Hujjat tili (= belgisi, Ic jadvali)",
  s: "Til davri / dialekt (Ic jadvali)",
  f: "Hujjat shakli ((0...), Id jadvali)",
  e: "Joy ((1/9), Ie jadvali)",
  p: "Xalq ((=...), If jadvali)",
  t: "Vaqt (\"...\", Ig jadvali)",
  k: "Umumiy tavsif (-02/-05, Ik jadvali)",
};
const TABLE_LABEL = {
  m: "asosiy jadval",
  l: "Ic jadvali (til)",
  s: "Ic jadvali (til davri/dialekt)",
  f: "Id jadvali (hujjat shakli)",
  e: "Ie jadvali (joy)",
  p: "If jadvali (xalqlar)",
  t: "Ig jadvali (vaqt)",
  k: "Ik jadvali (umumiy tavsif)",
};
const ORDER = ["m", "a", "l", "f", "e", "t"];
const STEP_NO = { m: 1, a: 2, l: 3, f: 4, e: 5, t: 6 };
const STOP = new Set(["va", "ham", "bilan", "uchun", "haqida", "boyicha", "yoki", "dan", "ning", "da"]);
const PAGE = 7;

const row = (tbl, i) => {
  const r = T[tbl] && T[tbl][i];
  return r ? { i, tbl, code: r[0], text: r[1], parent: r[2], flags: r[3], page: r[4], own: r[5], suf: r[6], note: r[7] } : null;
};
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const digits = (c) => c.replace(/\D/g, "");

// ---------- indekslar (bir marta quriladi) ----------
const IDX = {};
function idx(tbl) {
  if (IDX[tbl]) return IDX[tbl];
  const L = T[tbl];
  const kids = new Map();
  const roots = [];
  const byCode = new Map();
  const norm = [];
  L.forEach((r, i) => {
    if (!byCode.has(r[0])) byCode.set(r[0], i);
    const f = fold(r[1]);
    norm.push({ text: f, words: f.split(" ") });
    if (r[3] & 5) return; // guruh yoki yashirin yozuv
    const p = r[2];
    if (p >= 0 && !(L[p][3] & 5)) {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(i);
    } else roots.push(i);
  });
  IDX[tbl] = { kids, roots, byCode, norm };
  return IDX[tbl];
}

// ---------- aspekt (maxsus aniqlovchi) qo'llanilishi ----------
// Maxsus aniqlovchi (’, -, .0) o'zi aniqlangan bo'lim (owner) va uning barcha quyi sinflariga qo'shiladi (qo'llanma, 7-bet).
export function aspectSet(baseIdx) {
  const set = new Set();
  if (baseIdx < 0) return set;
  const b = T.m[baseIdx];
  if (!b || b[3] & 2 || !/^[\d.]+$/.test(b[0])) return set;
  const bd = digits(b[0]);
  T.m.forEach((r, i) => {
    if (!(r[3] & 2) || r[3] & 5 || r[5] < 0) return;
    if (bd.startsWith(digits(T.m[r[5]][0]))) set.add(i);
  });
  return set;
}
function aspectTree(baseIdx) {
  const set = aspectSet(baseIdx);
  const kids = new Map();
  const roots = [];
  for (const i of set) {
    const p = T.m[i][2];
    if (p >= 0 && set.has(p)) {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(i);
    } else roots.push(i);
  }
  return { set, kids, roots };
}

// ---------- qidiruv ----------
function fold(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ʻʼ‘’`´′']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function prepQuery(q) {
  let t = String(q || "");
  if (/[\u0400-\u04FF]/.test(t)) t = cyrillicToLatin(t);
  return fold(newToLatin(t));
}
const commonPrefix = (a, b) => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
};
function wordScore(t, w) {
  if (w === t) return 5;
  if (w.startsWith(t)) return 4;
  if (t.length >= 5 && w.length >= 4 && t.startsWith(w)) return 3;
  const cp = commonPrefix(t, w);
  if (cp >= 6 && cp >= Math.min(t.length, w.length) * 0.75) return 2;
  return 0;
}
export function looksLikeCode(q) {
  return /\d/.test(q) && /^[\d.’'`\-=():"+/*,[\]\s]+$/.test(q.trim());
}
export function searchRows(tbl, query, { limit = 8, allow = null } = {}) {
  const I = idx(tbl);
  if (looksLikeCode(query)) {
    const c = query.trim().replace(/[`']/g, "’").replace(/\s+/g, "");
    const out = [];
    if (I.byCode.has(c) && !(T[tbl][I.byCode.get(c)][3] & 4)) out.push(I.byCode.get(c));
    T[tbl].forEach((r, i) => {
      if (out.length < limit && r[0].startsWith(c) && !out.includes(i) && !(r[3] & 5) && (!allow || allow.has(i))) out.push(i);
    });
    return { rows: out.filter((i) => !allow || allow.has(i)).slice(0, limit), partial: false };
  }
  const toks = prepQuery(query).split(" ").filter((w) => w.length >= 2 && !STOP.has(w));
  if (!toks.length) return { rows: [], partial: false };
  const scored = [];
  const partialRows = [];
  I.norm.forEach((n, i) => {
    const r = T[tbl][i];
    if (r[3] & 5 || (allow && !allow.has(i))) return;
    let total = 0;
    let hit = 0;
    for (const t of toks) {
      let best = 0;
      for (const w of n.words) best = Math.max(best, wordScore(t, w));
      if (!best && t.length >= 4 && n.text.includes(t)) best = 1;
      if (best) { hit++; total += best; }
    }
    if (hit === toks.length) scored.push([total, n.text.length, i]);
    else if (hit > 0) partialRows.push([hit, total, n.text.length, i]);
  });
  if (scored.length) {
    scored.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    return { rows: scored.slice(0, limit).map((x) => x[2]), partial: false };
  }
  partialRows.sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2] || a[3] - b[3]);
  return { rows: partialRows.slice(0, limit).map((x) => x[3]), partial: true };
}

// ---------- qo'llanmada alohida yozuvi yo'q atamalar ----------
// Qisqartirilgan nashrda bunday atamalar uchun alohida indeks yo'q. Bot indeks "o'ylab topmaydi": faqat qo'llanma qoidasi
// (":" — oddiy nisbat belgisi, Ib jadvali, 9-bet) bo'yicha ikki mavjud sinfni bog'lashni taklif qiladi va buni aniq belgilaydi.
const HINTS = [
  { key: "etno", re: /e(n)?tn?o\s?ling/, nom: "Etnolingvistika", base: "81", rels: ["39"], near: [] },
  { key: "kult", re: /lingvo\s?(kultur|madaniy)|lingv\w*\s?kulturolog/, nom: "Lingvokulturologiya", base: "81", rels: ["008", "130.2", "39"], near: [] },
  { key: "neyro", re: /n(e(y|i)|ev)ro\s?ling/, nom: "Neyrolingvistika", base: "81", rels: ["612.8", "616.8"], near: ["81’23"] },
  { key: "sud", re: /sud\s?(ling|tilshun)|forens\w*\s?ling|(yuridik|huquqiy)\s?(ling|tilshun)|lingvoeksp|lingvistik\s?eksp/, nom: "Sud lingvistikasi", base: "81", rels: ["34", "343.9", "340.6"], near: [] },
  { key: "media", re: /media\s?(ling|tilshun)|mediatil|ommaviy\s?axborot\s?ling|jurnalistik\s?ling/, nom: "Medialingvistika", base: "81", rels: ["070", "659.3"], near: ["81’42"] },
];
function hintFor(query) {
  const q = prepQuery(query);
  return HINTS.find((h) => h.re.test(q)) || null;
}
const rowByCode = (code) => row("m", idx("m").byCode.get(code));
function hintView(S, h) {
  const b = rowByCode(h.base);
  const rs = h.rels.map(rowByCode);
  const r0 = rs[0];
  let text =
    `🔎 «${esc(h.nom)}» qo'llanmada <b>alohida indeks sifatida yo'q</b> (qisqartirilgan nashr).\n\n` +
    `Qo'llanma qoidasi bo'yicha uni ikki mavjud sinfning nisbati sifatida ifodalash mumkin (<code>:</code> — oddiy nisbat belgisi, Ib jadvali, 9-bet):\n` +
    `• <code>${esc(b.code)}</code> — ${esc(short(b.text, 60))} (${b.page}-bet)\n` +
    `• <code>${esc(r0.code)}</code> — ${esc(short(r0.text, 60))} (${r0.page}-bet)\n` +
    `Natija: <code>${esc(b.code)}:${esc(r0.code)}</code>`;
  if (rs.length > 1) text += `\n\nMuqobil (ikkinchi sinf sifatida):\n` + rs.slice(1).map((r) => `• <code>${esc(r.code)}</code> — ${esc(short(r.text, 60))}`).join("\n");
  if (h.near.length) text += `\n\nYaqin mavjud bo'limlar (boshqa yo'nalish, aynan shu emas):\n` + h.near.map(rowByCode).map((r) => `• <code>${esc(r.code)}</code> — ${esc(short(r.text, 60))}`).join("\n");
  text +=
    `\n\n⚠️ Bu aniq «${esc(h.nom)}» indeksi emas, qo'llanma qoidasi bo'yicha tuzilgan birikma; qaysi sinf mavzuingizga mos ekanini o'zingiz hal qilasiz. ` +
    `Til tanlangan bo'lsa (masalan, O'zbek tili), asosiy indeks o'sha til bo'ladi. Rasmiy indeks kerak bo'lsa, to'liq UO'K jadvali yoki kutubxonachi bilan tekshiring.`;
  const kb = [[btn(`✅ ${b.code}:${r0.code} ni tuzish`, `uk:hint:${h.key}:0`)]];
  rs.slice(1).forEach((r, i) => kb.push([btn(`🔁 ${b.code}:${r.code} · ${short(r.text, 30)}`, `uk:hint:${h.key}:${i + 1}`)]));
  h.near.forEach((c) => { const r = rowByCode(c); kb.push([btn(`📘 ${r.code} · ${short(r.text, 34)}`, `uk:ok:m:${r.i}`)]); });
  kb.push([btn("🌳 Daraxt bo'yicha", "uk:b:m:r:0"), btn("🔎 Boshqa so'z", "uk:q:m")]);
  kb.push([btn("🏠 Qadamga qaytish", `uk:${ORDER.includes(S.step) ? "s:" + S.step : "x"}`)]);
  return { text, kb };
}

// ---------- seans ----------
const fresh = () => ({ h: "", m: -1, r: -1, a: -1, l: -1, s: -1, f: -1, e: -1, p: -1, t: "", tc: null, k: -1, step: "m", slot: "m", mode: "" });
async function save(ctx, uid, S) { await ctx.db.setState(uid, "udk", S); }
const stepSlot = (step) => (step === "x" ? "m" : step);

function advance(S, from) {
  let i = ORDER.indexOf(from);
  if (i < 0) return "x";
  for (i = i + 1; i < ORDER.length; i++) {
    if (ORDER[i] === "a" && aspectSet(S.m).size === 0) continue;
    return ORDER[i];
  }
  return "x";
}
function previous(S, from) {
  let i = ORDER.indexOf(from);
  for (i = i - 1; i >= 0; i--) {
    if (ORDER[i] === "a" && aspectSet(S.m).size === 0) continue;
    return ORDER[i];
  }
  return "m";
}

// ---------- indeks tuzish ----------
const SIGN_NOTE = {
  "’": "’ — ajratish belgili maxsus aniqlovchi (’1/’9): asosiy indeksga mavzuning aspektini qo'shadi (qo'llanma, 7-bet)",
  "-": "- — defisli maxsus aniqlovchi (-1/-9) (qo'llanma, 7-bet)",
  ".": ".0 — nuqta-nolli maxsus aniqlovchi (.01/.09) (qo'llanma, 7-bet)",
};
function aspectSignNote(suf) {
  return SIGN_NOTE[suf[0]] || "maxsus aniqlovchi";
}
const ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100 };
export function romanToInt(s) {
  let n = 0;
  const u = s.toUpperCase();
  for (let i = 0; i < u.length; i++) {
    const v = ROMAN[u[i]];
    if (!v) return NaN;
    const nx = ROMAN[u[i + 1]] || 0;
    n += v < nx ? -v : v;
  }
  return n;
}
// Qo'llanma, Ig jadvali (55-bet): minglik — 1 raqam, yuzlik (asr) — 2 raqam, o'nlik — 3 raqam, yil — 4 raqam.
export function centuryCode(c) { return `"${String(c - 1).padStart(2, "0")}"`; }
export function yearCode(y) { return `"${String(y).padStart(4, "0")}"`; }

export function composeUdk(S) {
  if (!(S.m >= 0)) return null;
  const parts = [];
  const base = row("m", S.m);
  parts.push({ kind: "m", piece: base.code, r: base });
  if (S.a >= 0 && aspectSet(S.m).has(S.a)) {
    const a = row("m", S.a);
    parts.push({ kind: "a", piece: a.suf, r: a });
  }
  if (S.r >= 0) {
    parts.push({ kind: "rel", piece: ":" });
    parts.push({ kind: "r", piece: row("m", S.r).code, r: row("m", S.r) });
  }
  if (S.e >= 0) parts.push({ kind: "e", piece: row("e", S.e).code, r: row("e", S.e) });
  if (S.p >= 0) parts.push({ kind: "p", piece: row("p", S.p).code, r: row("p", S.p) });
  if (S.t) {
    const byCode = idx("t").byCode;
    const r = byCode.has(S.t) ? row("t", byCode.get(S.t)) : null;
    parts.push({ kind: "t", piece: S.t, r, custom: S.tc });
  }
  if (S.l >= 0) {
    const l = row("l", S.l);
    parts.push({ kind: "l", piece: l.code, r: l });
    if (S.s >= 0) {
      const st = row("s", S.s);
      parts.push({ kind: "s", piece: st.code.slice(4), r: st });
    }
  }
  if (S.f >= 0) parts.push({ kind: "f", piece: row("f", S.f).code, r: row("f", S.f) });
  if (S.k >= 0) parts.push({ kind: "k", piece: row("k", S.k).code, r: row("k", S.k) });
  return { index: parts.map((p) => p.piece).join(""), parts };
}

function pathOf(tbl, i, max = 4) {
  const chain = [];
  let p = T[tbl][i][2];
  while (p >= 0 && chain.length < 16) { chain.push(p); p = T[tbl][p][2]; }
  chain.reverse();
  return chain.slice(-max).map((j) => `${esc(T[tbl][j][0])} ${esc(short(T[tbl][j][1], 24))}`).join(" › ");
}

const PART_INFO = {
  e: "umumiy joy aniqlovchisi (1/9): obyektning geografik joylashuvi",
  p: "xalqlar umumiy aniqlovchisi (=...)",
  l: "umumiy til aniqlovchisi (= belgisi)",
  s: "til davri/dialekt qo'shimchasi (’ belgisi)",
  f: "hujjat shakli umumiy aniqlovchisi (0...)",
  k: "umumiy tavsif aniqlovchisi",
};

function explain(res, withPath = true) {
  const lines = [];
  let n = 0;
  for (const p of res.parts) {
    if (p.kind === "rel") {
      lines.push(`<code>:</code> — oddiy nisbat belgisi: ikki mavzu o'rtasidagi umumiy munosabat (Ib jadvali, qo'llanma 9-bet)`);
      continue;
    }
    n++;
    if (p.kind === "m" || p.kind === "r") {
      const head = p.kind === "m" ? "Asosiy indeks" : "Ikkinchi mavzu";
      let s = `<b>${n}. ${head}:</b> <code>${esc(p.piece)}</code> — ${esc(p.r.text)}`;
      const path = withPath ? pathOf("m", p.r.i) : "";
      if (path) s += `\n   Yo'l: ${path}`;
      s += `\n   <i>Manba: asosiy jadval, ${p.r.page}-bet</i>`;
      lines.push(s);
    } else if (p.kind === "a") {
      lines.push(
        `<b>${n}. Aspekt:</b> <code>${esc(p.piece)}</code> — ${esc(p.r.text)}\n   ${esc(aspectSignNote(p.piece))}\n   <i>Manba: asosiy jadval, ${p.r.page}-bet (${esc(p.r.code)})</i>`
      );
    } else if (p.kind === "t") {
      if (p.custom) {
        const rule = p.custom.k === "c"
          ? `${p.custom.v}-asr (I.M. keyin): asr 2 raqam bilan yoziladi — ${p.custom.v}-asr = ${p.piece} (namuna: "16" — XVII asr)`
          : `${p.custom.v}-yil: yil 4 raqam bilan yoziladi (namuna: "1789/1794")`;
        lines.push(`<b>${n}. Vaqt:</b> <code>${esc(p.piece)}</code> — ${esc(rule)}\n   <i>Manba: Ig jadvali, 55-bet (qoida)</i>`);
      } else if (p.r) {
        lines.push(`<b>${n}. Vaqt:</b> <code>${esc(p.piece)}</code> — ${esc(p.r.text)}\n   <i>Manba: Ig jadvali, ${p.r.page}-bet</i>`);
      } else lines.push(`<b>${n}. Vaqt:</b> <code>${esc(p.piece)}</code>`);
    } else {
      const label = { e: "Joy", p: "Xalq", l: "Hujjat tili", s: "Til davri", f: "Hujjat shakli", k: "Tavsif" }[p.kind];
      lines.push(
        `<b>${n}. ${label}:</b> <code>${esc(p.piece)}</code> — ${esc(p.r.text)}\n   ${esc(PART_INFO[p.kind])}\n   <i>Manba: ${TABLE_LABEL[p.r.tbl]}, ${p.r.page}-bet</i>`
      );
    }
  }
  return lines.join("\n\n");
}

// ---------- ko'rinishlar ----------
function cur(S) {
  const res = composeUdk(S);
  return res ? `\n\n🧮 Hozirgi indeks: <code>${esc(res.index)}</code>` : "";
}
function quickRows(slot, codes, perRow = 2, label = null) {
  const tbl = SLOT_TBL[slot];
  const I = idx(tbl);
  const btns = [];
  for (const c of codes) {
    if (!I.byCode.has(c)) continue;
    const i = I.byCode.get(c);
    const r = row(tbl, i);
    btns.push(btn(label ? label(r) : short(r.text, 30), `uk:ok:${slot}:${i}`));
  }
  const rows = [];
  for (let k = 0; k < btns.length; k += perRow) rows.push(btns.slice(k, k + perRow));
  return rows;
}
const chosenLine = (S, slot) => {
  const tbl = SLOT_TBL[slot];
  const v = slot === "t" ? S.t : S[slot];
  if (slot === "t") return S.t ? `\n✅ Tanlangan: <code>${esc(S.t)}</code>` : "";
  if (!(v >= 0)) return "";
  const r = row(tbl, v);
  return `\n✅ Tanlangan: <code>${esc(slot === "s" ? r.code.slice(4) : slot === "a" ? r.suf : r.code)}</code> — ${esc(short(r.text, 60))}`;
};
const navRow = (S, slot) => {
  const row1 = [];
  if (S.step !== "m") row1.push(btn("◀️ Orqaga", `uk:s:${previous(S, S.step)}`));
  const v = slot === "t" ? S.t : S[slot];
  if (slot !== "m" && (slot === "t" ? S.t : v >= 0)) row1.push(btn("🧹 Olib tashlash", `uk:cl:${slot}`));
  const out = [];
  if (row1.length) out.push(row1);
  if (S.m >= 0) out.push([btn("🏁 Natijani ko'rish", "uk:x")]);
  out.push([btn("🔙 Ilmiy tadqiqot", "uk:end")]);
  return out;
};

function stepView(S) {
  const slot = stepSlot(S.step);
  S.slot = slot;
  const no = STEP_NO[S.step] || 1;
  const head = (t) => card("🔢 UO'K (UDK) aniqlash", `${no}/6 — ${t}`);
  if (S.step === "m") {
    const kb = [
      ...quickRows("m", ["811.512.133", "811.161.1", "811.111", "821.512.133"], 2, (r) => short(r.text, 24)),
      ...quickRows("m", ["81"], 1, (r) => `${r.code} · ${short(r.text, 40)}`),
      [btn("🌳 Sinflar bo'yicha", "uk:b:m:r:0"), btn("🔎 So'z bilan qidirish", "uk:q:m")],
      ...navRow(S, "m"),
    ];
    return {
      text:
        head("Mavzu (asosiy indeks)") +
        "\n\nTadqiqot mavzusi qaysi sohaga tegishli? Tez tanlang, <b>sinflar bo'yicha</b> tushing yoki mavzuning asosiy so'zini yozing (masalan: <i>frazeologiya</i>, <i>fonetika</i>, <i>o'zbek tili</i>)." +
        "\n\n💡 Til haqidagi mavzu: avval <b>til</b>ni (masalan, O'zbek tili), keyingi qadamda <b>jihat</b>ni (fonetika, leksikologiya...) tanlaysiz." +
        chosenLine(S, "m") + cur(S),
      kb,
    };
  }
  if (S.step === "a") {
    const b = row("m", S.m);
    const n = aspectSet(S.m).size;
    return {
      text:
        head("Aspekt (maxsus aniqlovchi)") +
        `\n\nAsosiy indeks: <code>${esc(b.code)}</code> — ${esc(short(b.text, 70))}.\nQo'llanmada bu bo'lim uchun <b>${n}</b> ta maxsus aniqlovchi bor. Mavzuning qaysi jihati o'rganiladi? (masalan: fonetika, grammatika, leksikologiya, frazeologiya)` +
        chosenLine(S, "a") + cur(S),
      kb: [[btn("🌳 Jihatlar ro'yxati", "uk:b:a:r:0"), btn("🔎 Qidirish", "uk:q:a")], [btn("⏭ Aspektsiz davom etish", "uk:sk")], ...navRow(S, "a")],
    };
  }
  if (S.step === "l") {
    return {
      text:
        head("Hujjat tili (=)") +
        "\n\nIlmiy ish (maqola, dissertatsiya) <b>qaysi tilda yozilgan</b>? Bu mavzuning o'rganilayotgan tili emas, aynan <b>hujjat tili</b>." +
        chosenLine(S, "l") + cur(S),
      kb: [
        ...quickRows("l", ["=512.133", "=161.1", "=111"], 3, (r) => short(r.text.replace(/ tili$/, ""), 14)),
        [btn("🌳 Jadvaldan tanlash", "uk:b:l:r:0"), btn("🔎 Qidirish", "uk:q:l")],
        [btn("⏭ O'tkazib yuborish", "uk:sk")],
        ...navRow(S, "l"),
      ],
    };
  }
  if (S.step === "f") {
    return {
      text:
        head("Hujjat shakli (0...)") +
        "\n\nIlmiy ish qanday shaklda? (dissertatsiya, maqola, kitob, lug'at, darslik va h.k.)" + chosenLine(S, "f") + cur(S),
      kb: [
        ...quickRows("f", ["(043)", "(045)", "(02)", "(075.8)", "(038)", "(047.31)"], 1, (r) => `${r.code} ${short(r.text, 40)}`),
        [btn("🌳 Jadvaldan tanlash", "uk:b:f:r:0"), btn("🔎 Qidirish", "uk:q:f")],
        [btn("⏭ O'tkazib yuborish", "uk:sk")],
        ...navRow(S, "f"),
      ],
    };
  }
  if (S.step === "e") {
    return {
      text:
        head("Joy ((1/9))") +
        "\n\nMavzu biror joy bilan bog'liqmi (davlat, viloyat, shahar)? Masalan: <i>O'zbekiston</i>, <i>Farg'ona viloyati</i>." + chosenLine(S, "e") + cur(S),
      kb: [
        ...quickRows("e", ["(575.1)", "(575)"], 2, (r) => `${r.code} ${short(r.text, 22)}`),
        [btn("🌳 Jadvaldan tanlash", "uk:b:e:r:0"), btn("🔎 Qidirish", "uk:q:e")],
        [btn("⏭ O'tkazib yuborish", "uk:sk")],
        ...navRow(S, "e"),
      ],
    };
  }
  // t
  return {
    text:
      head("Vaqt (\"...\")") +
      "\n\nMavzu muayyan davr bilan bog'liqmi? (asr yoki yil). Nashr yili vaqt aniqlovchisi bilan belgilanmaydi — faqat <b>mavzuning</b> davri." + chosenLine(S, "t") + cur(S),
    kb: [
      [btn("🗓 Asrni kiritish", "uk:tm:c"), btn("📅 Yilni kiritish", "uk:tm:y")],
      [btn("🌳 Jadvaldan tanlash", "uk:b:t:r:0")],
      [btn("⏭ O'tkazib yuborish", "uk:sk")],
      ...navRow(S, "t"),
    ],
  };
}

function resultView(S) {
  const res = composeUdk(S);
  if (!res) return stepView({ ...S, step: "m" });
  const foot =
    `ℹ️ Indeks faqat qo'llanma jadvallaridagi yozuvlardan tuzildi (qisqartirilgan nashr); har bir qism yonida qo'llanma beti ko'rsatilgan — chop etilgan kitobda tekshirib olishingiz mumkin. Qo'llanma tartibni qat'iy belgilamaydi: qismlar mustaqil ma'noga ega, ko'rsatilgan tartib an'anaviy.`;
  const warn = S.h && S.r >= 0
    ? `⚠️ «${esc(S.h)}» qo'llanmada alohida indeks sifatida yo'q; bu indeks tilshunoslik (til) va «${esc(short(row("m", S.r).text, 50))}» nisbati sifatida qo'llanma qoidasi (":" belgisi, 9-bet) bo'yicha tuzildi.\n\n`
    : "";
  const mkBody = (withPath) => warn + `<b>UO'K indeksi:</b>\n<code>${esc(res.index)}</code>\n\n<b>Qismlar izohi:</b>\n\n${explain(res, withPath)}\n\n${foot}`;
  let body = mkBody(true);
  if (body.length > 3500) body = mkBody(false);
  const kb = [
    [btn("📘 Mavzu", "uk:s:m"), btn("🧩 Aspekt", "uk:s:a"), btn("🗣 Til", "uk:s:l")],
    [btn("📄 Shakl", "uk:s:f"), btn("🏛 Joy", "uk:s:e"), btn("🕰 Vaqt", "uk:s:t")],
    [btn("➕ Qo'shimchalar", "uk:ex"), btn("♻️ Qayta boshlash", "uk:rs")],
    [btn("🔙 Ilmiy tadqiqot", "uk:end")],
  ];
  return { text: card("🔢 UO'K natijasi", "qo'llanma jadvallari asosida", body), kb };
}

function extrasView(S) {
  const set = [];
  const lines = ["Qo'shimcha aniqlovchilar (ixtiyoriy):"];
  const mk = (slot, label) => `${S[slot] >= 0 ? "✅ " : ""}${label}`;
  const kb = [
    [btn(mk("r", "🔗 Ikkinchi mavzu (:)"), "uk:b:r:r:0")],
    [btn(mk("p", "👥 Xalq (=...)"), "uk:b:p:r:0")],
  ];
  if (S.l >= 0) kb.push([btn(mk("s", "🕰 Til davri / dialekt (’)"), "uk:b:s:r:0")]);
  kb.push([btn(mk("k", "🏷 Umumiy tavsif (-02...-05)"), "uk:b:k:r:0")]);
  for (const slot of ["r", "p", "s", "k"]) if (S[slot] >= 0) set.push(btn(`🧹 ${slot === "r" ? "Ikkinchi mavzu" : slot === "p" ? "Xalq" : slot === "s" ? "Til davri" : "Tavsif"}ni olib tashlash`, `uk:cl:${slot}`));
  for (const b of set) kb.push([b]);
  kb.push([btn("🏁 Natijaga qaytish", "uk:x")]);
  return { text: card("➕ Qo'shimchalar", "ixtiyoriy aniqlovchilar", lines.join("\n") + cur(S)), kb };
}

// daraxt / ro'yxat ko'rinishi
function kidsOf(S, slot, node) {
  if (slot === "a") {
    const t = aspectTree(S.m);
    return node < 0 ? t.roots : t.kids.get(node) || [];
  }
  const I = idx(SLOT_TBL[slot]);
  return node < 0 ? I.roots : I.kids.get(node) || [];
}
function browseView(S, slot, node, page) {
  S.slot = slot;
  const tbl = SLOT_TBL[slot];
  const items = kidsOf(S, slot, node);
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  page = Math.max(0, Math.min(page, pages - 1));
  const slice = items.slice(page * PAGE, page * PAGE + PAGE);
  let text;
  const kb = [];
  if (node >= 0) {
    const r = row(tbl, node);
    const path = pathOf(tbl, node);
    const shown = slot === "a" ? `${row("m", S.m).code}${r.suf}` : slot === "s" ? r.code.slice(4) : r.code;
    text = `🌳 <b>${esc(shown)}</b> — ${esc(r.text)}`;
    if (path) text += `\nYo'l: ${path}`;
    text += `\n<i>Manba: ${TABLE_LABEL[tbl]}, ${r.page}-bet</i>`;
    if (r.note) text += `\n\n📝 ${esc(r.note)}`;
    if (slot === "a") text += `\n\n🧮 Natija: <code>${esc(row("m", S.m).code + r.suf)}</code>`;
    text += items.length ? `\n\n⬇️ Quyi bo'linmalar (${items.length}):` : "\n\nBu yozuvning quyi bo'linmasi yo'q (qo'llanmada).";
  } else {
    text = `🌳 <b>${esc(SLOT_TITLE[slot])}</b>\n\nBo'limni tanlang (${items.length}):`;
  }
  for (const i of slice) {
    const r = row(tbl, i);
    const code = slot === "a" ? r.suf : slot === "s" ? r.code.slice(4) : r.code;
    kb.push([btn(short(`${code} · ${r.text}`, 56), `uk:b:${slot}:${i}:0`)]);
  }
  if (pages > 1) {
    const nav = [];
    const nid = node < 0 ? "r" : node;
    if (page > 0) nav.push(btn("◀️", `uk:b:${slot}:${nid}:${page - 1}`));
    nav.push(btn(`${page + 1}/${pages}`, `uk:b:${slot}:${nid}:${page}`));
    if (page < pages - 1) nav.push(btn("▶️", `uk:b:${slot}:${nid}:${page + 1}`));
    kb.push(nav);
  }
  if (node >= 0) kb.push([btn("✅ Shuni tanlash", `uk:ok:${slot}:${node}`)]);
  const up = [];
  if (node >= 0) {
    const p = T[tbl][node][2];
    const parentOk = p >= 0 && (slot !== "a" || aspectSet(S.m).has(p)) && !(T[tbl][p][3] & 5);
    up.push(btn("⬆️ Yuqori", `uk:b:${slot}:${parentOk ? p : "r"}:0`));
  }
  up.push(btn("🔎 Qidirish", `uk:q:${slot}`));
  kb.push(up);
  kb.push([btn("🏠 Qadamga qaytish", `uk:${ORDER.includes(S.step) ? "s:" + S.step : "x"}`)]);
  return { text, kb };
}

function searchView(S, slot, query, found) {
  const tbl = SLOT_TBL[slot];
  const { rows, partial } = found;
  if (!rows.length) {
    return {
      text: `🔎 «${esc(short(query, 60))}» bo'yicha jadvalda mos yozuv topilmadi.\n\nBoshqa so'z bilan yozing (masalan, mavzuning asosiy atamasi) yoki daraxt bo'ylab tanlang.`,
      kb: [[btn("🌳 Daraxt bo'yicha", `uk:b:${slot}:r:0`)], [btn("🏠 Qadamga qaytish", `uk:${ORDER.includes(S.step) ? "s:" + S.step : "x"}`)]],
    };
  }
  const kb = rows.map((i) => {
    const r = row(tbl, i);
    const code = slot === "a" ? r.suf : slot === "s" ? r.code.slice(4) : r.code;
    return [btn(short(`${code} · ${r.text}`, 56), `uk:b:${slot}:${i}:0`)];
  });
  kb.push([btn("🌳 Daraxt bo'yicha", `uk:b:${slot}:r:0`)]);
  kb.push([btn("🏠 Qadamga qaytish", `uk:${ORDER.includes(S.step) ? "s:" + S.step : "x"}`)]);
  const list = rows
    .map((i) => {
      const r = row(tbl, i);
      const code = slot === "a" ? r.suf : slot === "s" ? r.code.slice(4) : r.code;
      return `• <code>${esc(code)}</code> — ${esc(short(r.text, 90))}`;
    })
    .join("\n");
  return {
    text: `🔎 «${esc(short(query, 60))}» bo'yicha natijalar${partial ? " (so'zlarning bir qismi mos keldi)" : ""}:\n\n${list}\n\nYozuvni ochish uchun tanlang — keyin «✅ Shuni tanlash» tugmasi chiqadi.`,
    kb,
  };
}

async function show(ctx, chatId, mid, view) {
  if (mid) await ctx.tg.editHtml(chatId, mid, view.text, { inline_keyboard: view.kb });
  else await ctx.tg.sendHtml(chatId, view.text, { inline_keyboard: view.kb });
}

// ---------- kirish nuqtalari ----------
export async function startUdk(ctx, chatId, uid, mid = null) {
  const S = fresh();
  await save(ctx, uid, S);
  await show(ctx, chatId, mid, stepView(S));
}

function select(S, slot, i) {
  if (slot === "r" || slot === "m") S.h = "";
  if (slot === "t") {
    S.t = T.t[i][0];
    S.tc = null;
  } else S[slot] = i;
  if (slot === "m") {
    if (S.a >= 0 && !aspectSet(S.m).has(S.a)) S.a = -1;
    S.step = advance(S, "m");
  } else if (slot === "l") {
    S.s = -1;
    S.step = advance(S, "l");
  } else if (ORDER.includes(slot)) S.step = advance(S, slot);
  else S.step = "x";
}

export async function handleUdkCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const st = await ctx.db.getState(uid, 21600);
  let S = st && st.action === "udk" ? { ...fresh(), ...st.data } : fresh();
  const [, op, a1, a2, a3] = data.split(":");
  if (op !== "tm") S.mode = "";
  let view;

  if (op === "end") {
    await ctx.db.clearState(uid);
    await ctx.tg.editHtml(chatId, mid, card("📚 Ilmiy tadqiqot yordamchisi (OAK / GOST)", "Akademik shablonlar va standartlar", "Maqola va dissertatsiya rasmiylashtirish uchun tayyor andozalarni tanlang:"), researchMenu());
    return true;
  }
  if (op === "rs") { S = fresh(); view = stepView(S); }
  else if (op === "s") {
    S.step = ["m", "a", "l", "f", "e", "t"].includes(a1) ? a1 : "m";
    if (S.step !== "m" && S.m < 0) S.step = "m";
    if (S.step === "a" && aspectSet(S.m).size === 0) S.step = advance(S, "a");
    view = stepView(S);
  } else if (op === "sk") { S.step = advance(S, S.step); view = S.step === "x" ? resultView(S) : stepView(S); }
  else if (op === "x") view = resultView(S);
  else if (op === "ex") view = extrasView(S);
  else if (op === "cl") {
    const slot = a1;
    if (slot === "t") { S.t = ""; S.tc = null; } else if (slot in S) S[slot] = -1;
    if (slot === "l") S.s = -1;
    if (slot === "r") S.h = "";
    if (slot === "m") { S.a = -1; }
    view = ORDER.includes(S.step) ? stepView(S) : resultView(S);
  } else if (op === "b") {
    const slot = a1 in SLOT_TBL ? a1 : "m";
    const node = a2 === "r" ? -1 : Number(a2);
    view = browseView(S, slot, Number.isInteger(node) ? node : -1, Number(a3) || 0);
  } else if (op === "ok") {
    const slot = a1 in SLOT_TBL ? a1 : "m";
    const i = Number(a2);
    const ok = Number.isInteger(i) && T[SLOT_TBL[slot]][i] && !(T[SLOT_TBL[slot]][i][3] & 5) && (slot !== "a" || aspectSet(S.m).has(i));
    if (!ok) view = stepView(S);
    else {
      select(S, slot, i);
      view = S.step === "x" ? resultView(S) : stepView(S);
    }
  } else if (op === "hint") {
    const h = HINTS.find((x) => x.key === a1);
    const code = h && h.rels[Number(a2) || 0];
    if (h && code) {
      const I = idx("m");
      if (!(S.m >= 0)) S.m = I.byCode.get(h.base);
      S.r = I.byCode.get(code);
      S.h = h.nom;
      if (S.a >= 0 && !aspectSet(S.m).has(S.a)) S.a = -1;
      S.step = "x";
    }
    view = resultView(S);
  } else if (op === "q") {
    S.slot = a1 in SLOT_TBL ? a1 : "m";
    await save(ctx, uid, S);
    await ctx.tg.sendHtml(chatId, `🔎 <b>${esc(SLOT_TITLE[S.slot])}</b> bo'yicha qidirish.\n\nSo'z yoki iborani yozing (lotin yoki kirill), masalan: <i>frazeologiya</i>. Kod yozsangiz (masalan <code>811.512.133</code>) uning izohi chiqadi.`);
    return true;
  } else if (op === "tm") {
    S.mode = a1 === "y" ? "y" : "c";
    S.slot = "t";
    await save(ctx, uid, S);
    await ctx.tg.sendHtml(chatId, S.mode === "c"
      ? "🗓 <b>Asrni yozing</b> — rim yoki oddiy raqam bilan (masalan: <code>XX</code> yoki <code>20</code>). Milodiy 1–21-asrlar qabul qilinadi."
      : "📅 <b>Yilni yozing</b> — masalan: <code>1985</code> (milodiy 1–2999).");
    return true;
  } else view = stepView(S);

  await save(ctx, uid, S);
  await show(ctx, chatId, mid, view);
  return true;
}

export async function handleUdkText(ctx, chatId, uid, st, text) {
  const S = { ...fresh(), ...st.data };
  const raw = String(text || "").trim();
  if (S.mode === "c" || S.mode === "y") {
    if (S.mode === "c") {
      const m = raw.match(/([ivxlc]+|\d{1,2})/i);
      let c = m ? (/^\d+$/.test(m[1]) ? Number(m[1]) : romanToInt(m[1])) : NaN;
      if (!(c >= 1 && c <= 21)) {
        await ctx.tg.sendHtml(chatId, "⚠️ Asr 1 dan 21 gacha bo'lsin (masalan <code>XX</code> yoki <code>20</code>).");
        return;
      }
      S.t = centuryCode(c);
      S.tc = { k: "c", v: c };
    } else {
      const m = raw.match(/(\d{1,4})/);
      const y = m ? Number(m[1]) : NaN;
      if (!(y >= 1 && y <= 2999)) {
        await ctx.tg.sendHtml(chatId, "⚠️ Yilni raqam bilan yozing (masalan <code>1985</code>).");
        return;
      }
      S.t = yearCode(y);
      S.tc = { k: "y", v: y };
    }
    S.mode = "";
    S.step = advance(S, "t");
    await save(ctx, uid, S);
    await show(ctx, chatId, null, S.step === "x" ? resultView(S) : stepView(S));
    return;
  }
  const slot = S.slot && S.slot in SLOT_TBL ? S.slot : stepSlot(S.step);
  S.slot = slot;
  const tbl = SLOT_TBL[slot];
  let allow = null;
  if (slot === "a") allow = aspectSet(S.m);
  if (slot === "s" && S.l < 0) {
    await ctx.tg.sendHtml(chatId, "⚠️ Avval hujjat tilini tanlang.");
    return;
  }
  const found = searchRows(tbl, raw, { limit: 8, allow });
  const hint = slot === "m" && (!found.rows.length || found.partial) ? hintFor(raw) : null;
  await save(ctx, uid, S);
  await show(ctx, chatId, null, hint ? hintView(S, hint) : searchView(S, slot, raw, found));
}
