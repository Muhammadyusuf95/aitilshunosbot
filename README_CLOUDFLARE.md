# AI Tilshunos Bot v14 — Cloudflare Workers + D1 + Durable Objects

Telegram bot: o'zbek tili va adabiyoti (testlar, esse, BMB, milliy sertifikat, alifbo o'girish).
**Tashqi AI'siz, to'liq bazaga asoslangan** — internet/AI uzilsa ham ishlaydi.

## Tuzilma
```
src/index.js      kirish nuqtasi: webhook, bosh sahifa (/), /api/stats, /health
src/router.js     xabar va tugmalar marshrutlari, buyruqlar
src/guard.js      xavfsizlik: maxfiy kalit, takroriy update, spamdan himoya
src/stats.js      ommaviy statistika (a'zolar soni)
src/jobs.js       ommaviy xabarlar navbati (bepul tarif chegarasiga mos)
src/cron.js       har daqiqalik trigger: kun savoli, eslatmalar, g'oliblar
src/inline.js     inline rejim (@bot so'z)
src/handlers/     test, esse, vositalar, ijtimoiy, admin, guruh
src/data/         baza.json (savollar), essays.json
schema.sql        D1 jadvallari (qayta ishga tushirish xavfsiz)
legacy-python/    eski Render versiyasi (arxiv)
```

## Ishga tushirish
```bash
npm install
npx wrangler login
npx wrangler d1 create aitilshunos-db      # database_id ni wrangler.toml ga yozing
npm run db:init                            # jadvallarni yaratish/yangilash (xavfsiz)
npx wrangler secret put TELEGRAM_TOKEN
npx wrangler secret put WEBHOOK_SECRET     # MAJBURIY: uzun tasodifiy satr
npx wrangler secret put ADMIN_ID           # yoki wrangler.toml [vars] da
npm test && npm run deploy
```
Keyin brauzerda bir marta oching:
`https://aitilshunosbot.<subdomain>.workers.dev/set-webhook?secret=<WEBHOOK_SECRET>`
(webhook, buyruqlar menyusi va bot tavsifini o'zi sozlaydi).

**GEMINI_API_KEY endi kerak emas** — AI olib tashlangan.

## Offline ishlab chiqish
```bash
cp .dev.vars.example .dev.vars
npm run db:init:local
npm run dev        # lokal D1 + Workers
```

## BotFather'da bir martalik sozlamalar
- `/setinline` — inline rejimni yoqing (placeholder: `so'z yozing...`)
- `/setjoingroups` — yoqilgan bo'lsin (guruhda `/quiz`)
- Botni kanalda **admin** qiling (obuna tekshiruvi va kanalga e'lonlar uchun)

## Yangiliklar (v14)
- 👥 A'zolar soni: start xabari, `/stats`, bosh sahifa, `/api/stats`, bot tavsifi (har kuni yangilanadi), kanalga marra e'lonlari
- 🔒 Webhook maxfiy kaliti majburiy, vaqt-xavfsiz taqqoslash, takroriy update to'sig'i, spam limiti, xatolar haqida adminga xabar
- 📬 Ommaviy xabar navbati: bepul tarifdagi 50 so'rov chegarasida ham hamma foydalanuvchiga yetadi
- 🕶 Maxfiylik: `/maxfiylik`, `/ochirish`, reytingda ismni yashirish
- 🙋 Auditoriya tanlash, ulashish tugmalari, inline rejim, yangi buyruqlar (`/test /kun /top /profil /taklif`)
