import { fmtNum } from "./stats.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Bosh sahifa: jonli a'zolar soni bilan zamonaviy, yengil sahifa (tashqi resurslarsiz). */
export function landingHtml(cfg, st) {
  const bot = esc(cfg.BOT_USERNAME);
  const stat = (n, label) => `<div class="s"><b>${fmtNum(n)}</b><span>${label}</span></div>`;
  return `<!doctype html><html lang="uz"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI Tilshunos — O'zbek tili va adabiyoti boti</title>
<meta name="description" content="Testlar, esse tekshirish, BMB va milliy sertifikat tayyorgarligi, alifbo o'girish. ${fmtNum(st.users)} foydalanuvchi.">
<style>
:root{--bg:#f6f8fb;--fg:#12202e;--card:#fff;--ac:#1f7ae0;--mu:#5b6b7b}
@media(prefers-color-scheme:dark){:root{--bg:#0e1621;--fg:#e8eef5;--card:#17212b;--ac:#4aa3ff;--mu:#93a4b5}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:720px;margin:0 auto;padding:48px 20px}
h1{font-size:2rem;margin:0 0 8px}p{color:var(--mu);margin:0 0 24px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:24px 0}
.s{background:var(--card);border-radius:16px;padding:16px;text-align:center;box-shadow:0 1px 3px #0001}
.s b{display:block;font-size:1.7rem}.s span{color:var(--mu);font-size:.85rem}
a.cta{display:inline-block;background:var(--ac);color:#fff;text-decoration:none;padding:14px 28px;border-radius:14px;font-weight:600}
a.sec{margin-left:12px;color:var(--ac);text-decoration:none}
ul{padding-left:20px;color:var(--mu)}footer{margin-top:40px;color:var(--mu);font-size:.8rem}
</style></head><body><main>
<h1>🎓 AI Tilshunos</h1>
<p>O'zbek tili va adabiyoti bo'yicha test, esse, BMB va milliy sertifikat tayyorgarligi — Telegram'da, bepul.</p>
<div class="stats">
${stat(st.users, "foydalanuvchi")}${st.channel ? stat(st.channel, "kanal a'zosi") : ""}${stat(st.tests, "yechilgan test")}${stat(st.questions, "savollar bazasi")}
</div>
<a class="cta" href="https://t.me/${bot}">🚀 Botni ochish</a>${cfg.CHANNEL_URL ? `<a class="sec" href="${esc(cfg.CHANNEL_URL)}">📢 Kanal</a>` : ""}
<ul><li>🎯 Tezkor testlar, BMB 30, Attestatsiya 40</li><li>🏆 Kunlik musobaqalar va oylik reyting</li><li>📚 Online darslar · ✍️ Esse tekshirish</li><li>🔤 Lotin ↔ Kirill alifbo o'girish</li></ul>
<footer>v${esc(cfg.BOT_VERSION)} · Statistika har 10 daqiqada yangilanadi</footer>
</main></body></html>`;
}
