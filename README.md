# AI Tilshunos — Telegram bot (Cloudflare Workers + D1 + Durable Objects)

Bot **100% offline baza** asosida ishlaydi: hech qanday sun'iy intellekt yoki tashqi API'ga bog'liq emas. Savollar `src/data/baza.json` dan olinadi.

## Nima o'zgardi (v15.3)

- Milliy sertifikat bazasida **uzun matnli savollar**: savolga ixtiyoriy `parcha` maydoni qo'shildi. Matn avval alohida xabar bo'lib (kerak bo'lsa bo'linib) yuboriladi, so'ng qisqa savol va variantlar keladi. Matnli savollar kanal/musobaqa pollariga chiqmaydi.
- Milliy bazada bir xil sarlavhali, lekin variantlari boshqa savollar (masalan, «Imloviy jihatdan to'g'ri yozilgan qatorni toping») endi takror deb tashlab yuborilmaydi.

## Nima o'zgardi (v15.2)

- **🎓 Milliy sertifikat testi uchun alohida baza**: `src/data/milliy_test.json`. Foydalanuvchi 🎓 Milliy sertifikat → «Milliy sertifikat testi»ni tanlaydi, savollar sonini (10 / 20 / 30 / 50) yoki bo'limni belgilaydi — savollar faqat shu bazadan olinadi (ilgari ko'rmaganlari birinchi navbatda). Asosiy `baza.json` ga tegilmaydi.
- Milliy baza hali bo'sh bo'lsa, tugma o'lik qolmasin deb savollar vaqtincha asosiy bazadan olinadi; birinchi savol joylangan zahoti faqat milliy bazadan ishlaydi.
- Dars materiali (`src/data/sertifikat.json`) ga ixtiyoriy `test_bolim` maydoni qo'shildi: material ochilganda «🎯 Shu mavzuda test» tugmasi chiqadi va savollar milliy bazadan olinadi.

## Nima o'zgardi (v15)

- AI'ga bog'liq o'lik kod (`ai.js`, AI limitlari) olib tashlandi. Boshqa barcha mavjud funksiyalar (Ilmiy tadqiqot, haftalik g'oliblar, eski reyting bo'limlari, tezkor testlar va boshqalar) saqlangan.
- **Kunlik musobaqalar** va **kanal dasturi** (pastda).
- **Oylik umumiy reyting** (har oy 0 dan, oy oxirida kanalda e'lon) + har test bo'yicha alohida reyting.
- **📚 Online dars** bo'limi (siz joylaydigan baza, offline).
- **🎓 Milliy sertifikat** ichida: ✍️ Esse tekshirish (offline) va 📂 Materiallar (siz joylaydigan baza).
- **⏱ 30 soniyali mashq** (🎯 Testlar ichida): aralash 10, BMB 30, mavzulashtirilgan 30 (mavzuni tanlaysiz), attestatsiya 40 — istalgan vaqtda, bazadan tasodifiy, har savolga 30 soniya; reytingga yozilmaydi (XP yarmi).
- **🩺 Kanal diagnostikasi** (`/admin`): cron ishlayaptimi, baza jadvallari, botning kanal huquqlari, oxirgi xato; hamda kanalga sinov postlarini qo'lda yuborish tugmalari.
- Bot yangi jadvallarni (`schema.sql` ishga tushirilmagan bo'lsa ham) o'zi yaratadi.
- Faqat **bitta cron trigger** (`* * * * *`) ishlatiladi.
- Attestatsiya 40 savolga o'tkazildi.
- Xatolar tuzatildi: bazadagi takroriy savollar (27 ta), «Barchasi/A va B» variantlari aralashganda ma'nosini yo'qotishi, 3 variantli savollarda «—» tugmasi, bo'g'in sanashda `ʻ` belgisi unli deb hisoblanishi, imlo tekshiruvidagi yolg'on xabarlar, esse uchun cheksiz XP.

## Kunlik jadval (Toshkent vaqti)

| Vaqt | Kanalda | Botda |
|---|---|---|
| 07:30 | Kun savoli — quiz-poll | `/start daily` |
| 19:00–19:09 | Aralash test: 10 ta quiz-poll, har biri 30 soniya (har daqiqada bittadan), to'g'ri javob ko'rinadi | — |
| ~19:10 | Kreativ post: 3 ta testga havola tugmalari | — |
| 19:30 | «BMB testi boshlandi» posti | BMB 30 savol, har biriga 30 soniya |
| 20:00 | «Mavzulashtirilgan test» posti (kun mavzusi bilan) | 30 savol, bitta mavzu, 30 soniya |
| 21:00 | «Attestatsiya testi» posti | 40 savol, 30 soniya |
| 23:10 | Kun natijalari (TOP-5), TOP-3 ga bonus XP | — |
| Oyning oxirgi kuni 23:30 | Oylik reyting e'loni (TOP-10 + «Oy elchilari») | — |

- Musobaqa har kuni **bitta reytingli urinish**; yangi urinish **22:45** gacha boshlanadi. Savollar hamma uchun bir xil, bir kunda takrorlanmaydi.
- Har savolga 30 soniya **aniq** (Durable Object alarmi). Vaqt tugasa, savol o'zi o'tkaziladi. Ketma-ket 2 savolga javob bo'lmasa, test to'xtatiladi.
- Ball: BMB — 1.1/2.1/3.1 mezon (max 63.0), Attestatsiya — 100 ballik, Mavzu — to'g'ri javoblar soni. Teng ballda tezroq tugatgan oldinda.
- Natijadan keyin ikkita reyting alohida ko'rsatiladi: **shu testdagi o'rin** va **oylik umumiy reytingdagi o'rin**. 🏆 Reyting bo'limida: BMB / Mavzu / Attestatsiya (bugun), Oylik, O'tgan oy, Jami XP.
- Oylik reyting `monthly_points` jadvalida oy kaliti bilan saqlanadi — oy almashganda avtomatik 0 dan boshlanadi, hech narsa o'chirilmaydi.

## O'rnatish (GitHub → Cloudflare)

1. Zipni oching, GitHub'ga yuklang. Cloudflare (Workers Builds) deploy qiladi.
2. **D1 jadvallarini yangilang** (xavfsiz, mavjud ma'lumot o'chmaydi):  
   `npx wrangler d1 execute aitilshunos-db --remote --file=./schema.sql`  
   (yoki Cloudflare Dashboard → D1 → Console'ga `schema.sql` mazmunini qo'ying)
3. Secrets (Worker → Settings → Variables): `TELEGRAM_TOKEN`, `WEBHOOK_SECRET`.
4. Webhook (bir marta, buyruqlar va bot tavsifi ham yangilanadi): brauzerda `https://<worker-domeni>/set-webhook?secret=<WEBHOOK_SECRET>` ni oching.
5. Botni kanalda **administrator** qiling: xabar yuborish, xabarni mahkamlash, kanal ma'lumotlarini o'zgartirish huquqlari bilan.
6. Botda `/admin` → **📌 Kanal qo'llanmasi (pin)** — jadval posti joylanadi va pin qilinadi.
7. Trigger `wrangler.toml` da e'lon qilingan (`* * * * *`). Tekshirish: Cloudflare → Worker → Settings → Triggers → Cron Triggers.
8. Botda `/admin` → **🩺 Kanal diagnostikasi**: hammasi ✅ bo'lishi kerak. Pastdagi tugmalar bilan kanalga sinov postlarini darhol yuborib ko'rishingiz mumkin (kutib o'tirmasdan).

> Free rejada Durable Objects (SQLite) va cron bor — barchasi sig'adi. Foydalanuvchilar ko'payganda (10 000+) ommaviy xabar yuborish daqiqasiga 30 ta bilan cheklangani sababli Workers Paid rejasi tavsiya etiladi.

## Online dars bazasini joylash

Fayl: `src/data/darslar.json`. Namuna: `docs/darslar.namuna.json`.

```json
{ "bolimlar": [ { "nom": "Morfologiya", "emoji": "📘",
  "darslar": [ { "nom": "Ot so'z turkumi", "matn": "…", "test_bolim": "Ot" } ] } ] }
```

- `nom`, va `matn` / `havola` / `fayl` dan kamida bittasi majburiy.
- `matn` — oddiy matn (abzatslar bo'sh qator bilan). Uzun matn sahifalarga bo'linadi.
- `test_bolim` (ixtiyoriy) — dars oxirida «🎯 Shu mavzuda test» tugmasi, savollar bazadan olinadi (bo'lim yoki kalit so'z).
- `fayl` (ixtiyoriy) — Telegram `file_id` yoki https havola. **file_id olish:** admin sifatida botga hujjat/video/audio yuboring — bot file_id ni qaytaradi.
- Yangi dars ochilganda +3 XP, ko'rilgan darslar ✅ bilan belgilanadi.
- Fayl bo'sh bo'lsa, bo'lim «Darslar tez orada joylanadi» deb ko'rinadi.

## Milliy sertifikat testlari bazasi

Fayl: `src/data/milliy_test.json` → `tests` ro'yxati. Namuna: `docs/milliy_test.namuna.json`. Format `baza.json` bilan bir xil: `question`, `options` (2–4 ta), `correct_option_id` (0 dan), `explanation`, `bolim`. `bolim` bo'yicha «📚 Bo'lim bo'yicha» tanlash ishlaydi. Bir xil savol matni takror qo'shilsa, bittasi hisoblanadi.

## Milliy sertifikat materiallari

Fayl: `src/data/sertifikat.json`. Namuna: `docs/sertifikat.namuna.json`. Maydonlar: `nom`, `bolim` (guruhlash), `matn`, `havola`, `fayl`, `test_bolim` (ixtiyoriy — milliy bazadagi bo'lim nomi yoki kalit so'z). Esse namunalari — `src/data/essays.json`.

## Esse tekshirish (offline)

Ball qo'ymaydi (mazmunni qoidalar bilan baholab bo'lmaydi); hajm, abzatslar, gap uzunligi, bosh harf, takrorlangan so'zlar, leksik xilma-xillik, h/x, oʻ/gʻ, tinish belgilarini tekshiradi. Kuniga 3 ta tekshiruv uchun +15 XP.

## Savollar bazasini yangilash

`src/data/baza.json` → `tests` ro'yxati. Har savol: `question`, `options` (2–4 ta), `correct_option_id`, `explanation`, `bolim`. Kanal poll'lari uchun savol ≤ 292 belgi, variant ≤ 100 belgi bo'lsin (uzunlari avtomatik chetlab o'tiladi). Mavzulashtirilgan test uchun bo'limda kamida 30 savol bo'lishi kerak.

## Mahalliy tekshiruv

```
npm install
npm test                 # 130 ta avtomatik test
cp dev.vars.example .dev.vars
npm run db:init:local && npm run dev
```

## v16: bloklagan / qaytgan foydalanuvchilar hisobi

- `my_chat_member`: foydalanuvchi botni bloklasa — bazada `status='blocked'`, `block_by='user'`, `blocked_at`, `block_count` yoziladi va unga ommaviy xabar yuborilmaydi. Blokdan chiqarsa — `active` holatga qaytadi, `returned_at` yoziladi va «Qaytganingiz bilan!» xabari yuboriladi (`WELCOME_BACK = "0"` bilan o'chiriladi).
- Yangi ustunlar (`blocked_at`, `block_by`, `returned_at`, `block_count`) bot ishga tushganda o'zi qo'shiladi — mavjud ma'lumotga tegmaydi. `schema.sql` ni qayta ishga tushirish shart emas.
- Ommaviy son (`/stats`, Start xabari, bosh sahifa, `/api/stats`, bot profili) — **jami foydalanuvchilar**. Bloklaganlar soni faqat admin panelida ko'rinadi. `PUBLIC_USERS_MODE = "active"` qilinsa, ommaviy son faqat faollarni sanaydi.
- Bot profilidagi «👥 N a'zo» (qisqa va uzun tavsif) har 30 daqiqada yangilanadi (matn o'zgargandagina).
- `/sozlamalar` va `/stop` buyruqlari, eslatma/viktorina xabarlari ostida «🔕 o'chirish» tugmasi — foydalanuvchi botni bloklamasdan xabarlarni o'chira oladi.
- Admin «Bloklash» tugmasi endi haqiqatan cheklaydi (`block:<id>` kaliti) va `block_by='admin'` bilan belgilanadi; admin bloklaganlar `my_chat_member` orqali o'z-o'zidan chiqib ketmaydi.
- Ommaviy yuborishda faqat 403 va «chat not found» xatolari foydalanuvchini bloklangan deb belgilaydi (boshqa 400 xatolar endi belgilamaydi).

## v17: Attestatsiya testi uchun alohida baza

- Fayl: `src/data/attestatsiya.json` (namuna: `docs/attestatsiya.namuna.json`). Savol maydonlari `milliy_test.json` bilan bir xil: `question`, `options` (2–6 ta), `correct_option_id`, `explanation`, `bolim`, ixtiyoriy `parcha`, `manba`. Savollar `tests` ro'yxatiga qo'shiladi. Boshlang'ich to'plam `baza.json` dagi attestatsiya savollaridan **nusxa** (`baza.json` o'zgarmagan).
- «Attestatsiya (40 savol)» tugmasi (Sertifikat menyusi va Testlar menyusi) endi shu bazadan ishlaydi; ball va toifa tahlili avvalgidek. «🎚 Soni / bo'lim» tugmasi — 10/20/30/40 ta savol yoki bo'lim bo'yicha test.
- Baza bo'sh bo'lsa — eski usul (asosiy baza) ishlaydi, tugmalar o'lik bo'lib qolmaydi.
- 21:00 «Attestatsiya testi» musobaqasi va mashq rejimi ham shu bazadan savol oladi (kamida 40 ta pollga yaroqli savol bo'lsa; aks holda asosiy baza).
- Materiallarda `"test_baza": "attestatsiya"` yozilsa, «🎯 Shu mavzuda test» tugmasi `test_bolim` bo'yicha Attestatsiya bazasidan savol beradi (yozilmasa — Milliy sertifikat bazasi, avvalgidek).
- Admin panelida Attestatsiya bazasidagi savollar soni ko'rinadi. Yangi D1 jadval/ustun kerak emas.
