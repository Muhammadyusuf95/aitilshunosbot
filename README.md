# AI Tilshunos v13.0

Ona tili va adabiyot bo'yicha Telegram bot: abituriyent, o'qituvchi, talaba va tadqiqotchilar uchun.

## Ishga tushirish
1. `pip install -r requirements.txt`
2. `.env.example` ni `.env` ga nusxalab to'ldiring (yoki hosting "Environment" bo'limiga kiriting). **Majburiy:** `TELEGRAM_TOKEN`, `GEMINI_API_KEY`.
3. `python main.py`

`DATABASE_URL` (Neon/Postgres) bo'lmasa, bot avtomatik SQLite bilan ishlaydi. Eski `users` jadvali saqlanadi, yangi ustunlar o'zi qo'shiladi.
Bot kanalda (`CHANNEL_USERNAME`) **admin** bo'lishi kerak (obunani tekshirish va avto-post uchun).

## Tuzilma
```
main.py            kirish nuqtasi
app/config.py      sozlamalar (faqat muhit o'zgaruvchilari)
app/db.py          Postgres/SQLite qatlami
app/ai.py          Gemini (zaxira modellar, JSON, rasm)
app/questions.py   savollar: baza.json + AI aralash
app/practice.py    yakka mashq mantiqi
app/textfmt.py     Markdown→HTML, uzun matnni bo'lish
app/handlers/      core, tools, essays, tests, group, profile, admin, inline
app/web.py         Mini-App reyting + /health
app/scheduler.py   kunlik avto-post
data/              baza.json, namunaviy esselar
tests/             pytest (soxta Telegram bilan)
```
Testlar: `python -m pytest tests -q`

## Kanal jadvali (Toshkent vaqti, `BOT_TZ` bilan o'zgaradi)
07:30 Kun savoli · 19:30 Tezkor 10 talik · 20:00 Mavzulashtirilgan 30 talik · 20:30 BMB 30 talik · 21:00 Attestatsiya 40 talik.
Bot kanalda **admin** bo'lib, post va so'rovnoma yuborish huquqiga ega bo'lishi shart. Kanal so'rovnomalari anonim (Telegram cheklovi).

## Mavzu himoyasi (v13)
Bot faqat til, adabiyot va filologik ilmiy tadqiqot bo'yicha javob beradi. Taqiqlangan: din, siyosat, davlat/rahbar/amaldorni maqtash yoki tanqid, qonunchilik, ekstremizm, haqorat, behayo mazmun, tibbiyot/huquq/moliya va boshqa sohalar.
Qatlamlar (`app/security.py`, `app/ai.py`):
1. **Kirish filtri** — toifalarga ajratadi (`classify`): qat'iy (ekstremizm, haqorat, behayo, injection — 2 ball) va mavzudan tashqari (1 ball). Kirill→lotin, apostrof, leet (`h@qorat`), harf oralig'i (`s i y o s a t`), cho'zilgan harflar, rus va ingliz o'zaklari hisobga olinadi.
2. **Noaniq so'zlar** («vazir», «hokim», «imom», «sud», «dori»…) faqat til/adabiyot konteksti bo'lmaganda to'siladi; kontekst bo'lsa, qaror AI'ga qoldiriladi. Ro'yxatlar `security.py` boshida — `SOFT` ga ko'chirsangiz yumshaydi, `RELIGION`/`POLITICS` ga qo'shsangiz qattiqlashadi.
3. **Prompt-injection himoyasi** — foydalanuvchi matni `<<<MATN … MATN>>>` ichida «faqat ma'lumot» sifatida beriladi; «ko'rsatmani unut», «system prompt» kabi urinishlar 2 ball.
4. **Gemini safety settings** (nafrat, ta'qib, behayo, xavfli mazmun) + `OFFTOPIC_REFUSED`.
5. **Chiqish filtri** — AI javobi va AI yaratgan test savollari ham tekshiriladi.
6. **O'ziga zarar** haqida yozilsa — jazo emas, g'amxo'r javob (ball yozilmaydi).
7. **Ogohlantirishlar:** 24 soatda 3 ball → 24 soat AI cheklovi (bazada saqlanadi, qayta ishga tushsa ham yo'qolmaydi). Admin: `/unblock ID`, `/xavfsizlik` (hisobot). Foydalanuvchilar uchun: `/qoidalar`.

## Cloudflare / konteyner
`Dockerfile` tayyor (`python main.py`, `/health` tekshiruvi, 8080-port). Bot **long-polling** va fon oqimlari bilan ishlaydi, shuning uchun oddiy Cloudflare Workers'da emas, **doimiy ishlaydigan konteynerda** (Cloudflare Containers yoki VPS) turishi kerak. Konteyner diski vaqtinchalik — **`DATABASE_URL` (Neon/Postgres) ni albatta o'rnating**, aks holda reyting, seriya va cheklovlar qayta ishga tushganda yo'qoladi. `KEEP_ALIVE` faqat Render kabi uxlab qoladigan hostingda kerak (standart: o'chiq).


## v12.1 — o'sish funksiyalari
- 🔗 Kanal → bot: kanal postlari/yakuniy xabarlarda botga o'tish tugmalari (`?start=daily|quick`)
- 🔔 Eslatmalar: kuniga 18:00 da (seriya uzilishi arafasida / 3 kun kirmaganlarga), `/eslatma` bilan o'chirish
- 🏆 Haftalik g'oliblar: yakshanba 19:00, TOP-3 kanalga + XP + nishon. Sovrin matni: `WEEKLY_PRIZE` env
- 📅 Imtihon sanog'i va kunlik reja (➕ Yana → Imtihon sanasi)
- 🖼 Natija kartochkasi (PNG, Pillow) — test yakunida
- ⚔️ Do'st bilan bellashuv (`?start=duel_ID`)
- 🏫 Sinf rejimi: o'qituvchi sinf kodi, topshiriq, natijalar; o'quvchi `?start=cls_KOD`
Soddalashtirish: Aqliy mashq olib tashlandi, Qadimgi turkiy → etimologiyaga qo'shildi, Tadqiqotchi → Til asboblari ichida, asosiy menyu qisqartirildi.


## v12.2 — quiz testlarining yangi tartibi
- ✋ **Lobby:** har bir guruh/kanal testi kamida **2 kishi** «Men tayyorman»ni bosgach boshlanadi (`MIN_PLAYERS`). Bir kishi ikki marta bossa hisoblanmaydi; «Hozir boshlash» olib tashlandi.
- ⏸ **Pauza:** ketma-ket 2 ta savolga hech kim javob bermasa, test to'xtaydi va kamida bir kishi «▶️ Davom etish»ni bosgach davom etadi. `QUIZ_PAUSE_MAX_MIN` (standart 60) daqiqa ichida bosilmasa, test yakunlanadi.
- 🕒 **Jadval:** kanaldagi asosiy vaqtlar saqlanadi. Faqat pauza davomiyligi shu kungi keyingi testlarga qo'shiladi (kv: `sched_shift:SANA`). Lobby keyingi test vaqtiga ulguradigan qilib yopiladi, shuning uchun ishtirokchi kutish jadvalni surmaydi; oxirgi test lobbisi `LAST_LOBBY_MIN` daqiqa ochiq.
- 📝 **Ochiq savollar:** so'rovnomalar endi yopilmaydi (`open_period` yo'q). Test tugagach kirgan odam avval o'z variantini belgilaydi, shundan so'ng to'g'ri javob va izohni ko'radi; javob belgilamaganga savol ishlanmagandek ko'rinadi. Reytingga faqat savol vaqti ichidagi javoblar kiradi.
- 📅 `/jadval` — bugungi kanal jadvali (surilgan vaqtlar bilan); 🔔 `/testxabar` — lobby ochilganda xabar olish (faqat foydalanuvchi o'zi yoqsa; 20 daqiqada ko'pi bilan 1 ta xabar).
- 📣 Lobbida «Do'stni chaqirish» tugmasi, yakuniy xabarda «Test boshiga o'tish» havolasi.
- Kanal so'rovnomalaridagi ovozlarni bilish uchun bot `poll` yangilanishlarini ham qabul qiladi (`allowed_updates`).

## v12.3 — kanal testi reytingi botda
- 🏆 Kanal testi yakunlangach, kanal postidagi «Test reytingi (botda)» tugmasi botdagi shu testning reytingini ochadi.
- Kanal so'rovnomalari anonim bo'lgani uchun, kanal ovozlari reytingga kirmaydi. Test savollari saqlanadi (`channel_tests`) va foydalanuvchi uni botda «📝 Testni botda ishlash» orqali ishlaydi.
- Har bir test o'z reytingiga ega (`channel_results`): to'g'ri javoblar soni, teng bo'lsa — tezlik. Har kishi uchun faqat birinchi urinish hisobga olinadi. Ishtirokchilar ko'paygani sari o'rinlar o'zgaradi («🔄 Yangilash»).
- Botda ishlangan natija umumiy reytingga ham qo'shiladi (XP va haftalik TOP).
- `/testlar` — so'nggi kanal testlari ro'yxati va ularning reytingi.
- Havola: `?start=ct_ID`.
