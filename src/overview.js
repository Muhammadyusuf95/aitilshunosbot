// 📊 /start dagi umumiy ko'rinish: har bir bazada nechta test, Online darsda qaysi mavzular bor.
import { totalCount } from "./bank.js";
import { milliyCount } from "./milliy_bank.js";
import { attestCount } from "./attest_bank.js";
import { LESSONS } from "./content_data.js";
import { MAT_SECTIONS, MAT_KEYS, materialCounts, recentTitles } from "./materials.js";
import { esc } from "./textfmt.js";
import { fmtNum } from "./stats.js";

/** Bazalar bo'yicha testlar soni (fayl + D1, takrorlarsiz). */
export function testCounts() {
  const baza = totalCount();
  const milliy = milliyCount();
  const attest = attestCount();
  return { baza, milliy, attest, jami: baza + milliy + attest };
}

/** /start uchun HTML blok. Admin uchun D1 dagi qatorlar soni ham qo'shiladi. */
export async function botOverview(ctx, isAdmin = false) {
  const t = testCounts();
  const lines = [
    "📊 <b>Bazada</b>",
    `📚 Asosiy (BMBA, 10 talik, kun savoli): <b>${fmtNum(t.baza)}</b> ta test`,
    `🎓 Milliy sertifikat: <b>${fmtNum(t.milliy)}</b> ta test`,
    `👩‍🏫 Attestatsiya: <b>${fmtNum(t.attest)}</b> ta test`,
    `Jami: <b>${fmtNum(t.jami)}</b> ta test`,
  ];

  const [counts, titles] = await Promise.all([materialCounts(ctx.db), recentTitles(ctx.db, 3)]);
  const lessonTotal = LESSONS.reduce((n, b) => n + b.darslar.length, 0);
  const matTotal = MAT_KEYS.reduce((n, k) => n + counts[k], 0);
  lines.push("", `📖 <b>Online dars</b> — ${matTotal + lessonTotal} ta material`);
  for (const k of MAT_KEYS) {
    const sec = MAT_SECTIONS[k];
    const names = titles[k].map(n => esc(n.length > 28 ? n.slice(0, 27) + "…" : n));
    const tail = counts[k] ? `: ${names.join(", ")}${counts[k] > names.length ? " va b." : ""}` : " (tez orada)";
    lines.push(`${sec.emoji} ${sec.nom} — ${counts[k]} ta${tail}`);
  }
  for (const b of LESSONS) {
    if (b.darslar.length) lines.push(`${b.emoji} ${esc(b.nom)} — ${b.darslar.length} ta dars`);
  }

  if (isAdmin) {
    try {
      const rows = await ctx.db.all("SELECT baza, COUNT(*) AS n FROM bank_questions GROUP BY baza");
      const d1 = Object.fromEntries(rows.map(r => [r.baza, Number(r.n || 0)]));
      lines.push(
        "",
        `🛡 <i>Admin: D1 da — baza ${fmtNum(d1.baza || 0)}, milliy ${fmtNum(d1.milliy || 0)}, attest ${fmtNum(d1.attest || 0)}.</i>`,
        "<i>/testlar · /material · /materiallar</i>"
      );
    } catch { /* jadval hali yo'q */ }
  }
  return lines.join("\n");
}
