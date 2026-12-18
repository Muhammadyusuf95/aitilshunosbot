import { readFileSync, writeFileSync } from "node:fs";
import { cyrillicToLatin } from "../../src/translit.js";
const raw = JSON.parse(readFileSync("udk_raw2.json", "utf8"));
const normCode = (c) => c.replace(/[`'‘ʼ]/g, "’").replace(/\s+/g, "");
const clean = (s) => s.replace(/\s+/g, " ").trim();
function lat(s) {
  s = clean(s);
  const letters = s.replace(/[^А-ЯЁа-яёЎўҚқҒғҲҳ]/g, "");
  const allCaps = letters.length > 3 && letters === letters.toUpperCase();
  let o = cyrillicToLatin(allCaps ? s.toLowerCase() : s);
  if (allCaps) { o = o.charAt(0).toUpperCase() + o.slice(1); o = o.replace(/([.!?] )([a-z])/g, (m, a, b) => a + b.toUpperCase()); }
  return o.replace(/[ʻʼ‘`]/g, "'");
}
// ---- jadval ajratish
const AUX = [
  ["l", 10, 20], ["f", 21, 26], ["e", 27, 51], ["p", 52, 54], ["t", 55, 58], ["k", 60, 76],
];
const tables = { m: [], l: [], f: [], e: [], p: [], t: [], k: [] };
for (const e of raw.main) tables.m.push(e);
for (const e of raw.aux) {
  const row = AUX.find(([, a, b]) => e.page >= a && e.page <= b);
  if (row) tables[row[0]].push(e);
}
const digitsOf = (code) => code.replace(/[^0-9]/g, "");
function inner(tbl, code) {
  if (tbl === "m") return code;
  if (tbl === "l") return code.replace(/^=/, "");
  if (tbl === "ls") return code.replace(/^=\.\.\./, "");
  if (tbl === "e") return code.replace(/^\(|\)$/g, "");
  if (tbl === "f") return code.replace(/^\(=?|\)$/g, "");
  if (tbl === "p") return code.replace(/^\(=?|\)$/g, "");
  if (tbl === "t") return code.replace(/^"|"$/g, "");
  if (tbl === "k") return code.replace(/^-/, "");
  return code;
}
const out = {};
const stats = {};
for (const [tbl, list0] of Object.entries(tables)) {
  // tozalash va takrorlarni olib tashlash
  const seen = new Set();
  const list = [];
  for (const e of list0) {
    let code = normCode(e.code);
    if (tbl === "e" && !/^\(\d/.test(code)) {
      // (=...) xalqlar jadvali If sahifalarida ham bo'lishi mumkin; bu yerda faqat joy kodlari
      if (!/^\(=/.test(code)) continue;
    }
    if (tbl === "l" && !/^=/.test(code)) continue;
    if (tbl === "f" && !/^\(0/.test(code)) continue;
    if (tbl === "p" && !/^\(=/.test(code)) continue;
    if (tbl === "t" && !/^"/.test(code)) continue;
    if (tbl === "k" && !/^-/.test(code)) continue;
    if (tbl === "m" && !/^\d/.test(code)) continue;
    const key = code;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ code, text: lat(e.text), c: clean(e.text), page: e.page, note: e.note });
  }
  // (=...) kodlari Ie sahifalarida bo'lsa p ga ko'chirish
  stats[tbl] = list.length;
  out[tbl] = list;
}
// If jadvali (xalqlar) Ie/If chegarasida: e ichidan (= bilan boshlanganlarni p ga o'tkazish
const moved = out.e.filter((x) => /^\(=/.test(x.code));
out.e = out.e.filter((x) => !/^\(=/.test(x.code));
out.p = out.p.concat(moved);
// til davri/dialekt qo'shimchalari (=...’01 va h.k.) alohida jadval
out.ls = out.l.filter((x) => /^=\.\.\.’/.test(x.code));
out.l = out.l.filter((x) => !/^=\.\.\.’/.test(x.code));
// ---- ierarxiya va bayroqlar
function build(tbl) {
  const L = out[tbl];
  const keyOf = (x) => inner(tbl, x.code);
  const byKey = new Map(L.map((x, i) => [keyOf(x), i]));
  const keys = [...byKey.keys()];
  L.forEach((x, i) => {
    const k = keyOf(x);
    x.group = /[\/+]/.test(k) && !/^\d+$/.test(k);
    x.hidden = tbl === "e" && /^1-/.test(k);
    x.special = null;
    if (tbl === "m") {
      let m;
      if ((m = k.match(/^(\d[\d.]*?)(’.+)$/))) x.special = { owner: m[1], suf: m[2] };
      else if ((m = k.match(/^(\d[\d.]*?)(-[\d.]+)$/))) x.special = { owner: m[1], suf: m[2] };
      else if ((m = k.match(/^(\d+(?:\.\d+)*?)(\.0\d*(?:\.\d+)*)$/))) x.special = { owner: m[1], suf: m[2] };
    }
    // ota: eng uzun to'g'ri prefiks
    let best = -1, bl = 0;
    for (let n = k.length - 1; n >= 1; n--) {
      const p = k.slice(0, n);
      const j = byKey.get(p);
      if (j !== undefined && j !== i && !L[j].group) {
        const nxt = k[n];
        if (/[0-9.’\-*]/.test(nxt) || p.length) { best = j; bl = n; break; }
      }
    }
    x.parent = best;
  });
  return L;
}
for (const t of Object.keys(out)) build(t);
// owner indekslari (faqat m): owner kodi bo'yicha index
const mIdx = new Map(out.m.map((x, i) => [x.code, i]));
out.m.forEach((x) => { if (x.special) x.special.ownerIdx = mIdx.has(x.special.owner) ? mIdx.get(x.special.owner) : -1; });
// ixcham yozuv
const pack = {};
for (const [t, L] of Object.entries(out)) {
  pack[t] = L.map((x) => {
    const notes = x.note.map(clean).filter((s) => s && !/^Махсус аниқловчилар/.test(s)).join(" ");
    const row = [x.code, x.text, x.parent, (x.group ? 1 : 0) | (x.special ? 2 : 0) | (x.hidden ? 4 : 0), x.page];
    if (x.special) row.push(x.special.ownerIdx, x.special.suf);
    else row.push(-1, "");
    row.push(notes ? lat(notes).slice(0, 420) : "");
    return row;
  });
}
writeFileSync("udk.json", JSON.stringify(pack));
writeFileSync("../../src/data/udk.json", JSON.stringify(pack));
console.log(stats, Object.fromEntries(Object.entries(pack).map(([k, v]) => [k, v.length])));
console.log("size", JSON.stringify(pack).length);
const showCodes = ["81", "811", "811.512.133", "81’34", "81’373.7", "82-1", "821.512.133", "004.01", "639.1.052"];
for (const c of showCodes) { const i = out.m.findIndex((x) => x.code === c); const x = out.m[i]; console.log(c, i, x && [x.text, x.parent >= 0 ? out.m[x.parent].code : null, JSON.stringify(x.special)]); }
console.log("orphans m:", out.m.filter((x) => x.parent < 0).length, out.m.filter((x) => x.parent < 0).slice(0, 25).map((x) => x.code).join(" "));
