# 📣 Hamkor kanal va guruhlar (v19)

Kanal/guruh egasi botni o'z chatiga **administrator** qiladi — bot uni avtomatik ulaydi.

## Nima qila oladi
- **Kunlik savol** — har kuni 08:00–12:00 oralig'ida (yuklama tekis taqsimlanadi) har bir ulangan chatga yuboriladi.
- **Istalgan sondagi test** — BMB, Attestatsiya yoki Milliy sertifikat bazasidan (1–100 ta, aralash yoki bo'lim bo'yicha,
  har savolga 15/20/30/45/60 soniya). Savollar har chat uchun takrorlanmaydi. Kuniga 10 tagacha test.
- **Guruh reytingi** — guruhda javoblar hisoblanadi: test oxirida TOP-10, `/reyting` — oylik reyting.
- **Natija ostida** bot va @onatilidanyordam havolalari (matn va tugmalar) + «Shu testni botda ishlash».

## Egasi uchun
- Botda: **📣 Kanal va guruhim** (yoki `/kanal`) → chatni tanlang → 📝 Test tayyorlash.
- Avtomatik ulanmasa: `/kanal @username` yoki kanaldan xabar forward qiling.
- Guruhda (faqat administrator): `/ulash`, `/test bmb 20`, `/test attest 30 45`, `/test milliy 10`, `/kunlik`, `/reyting`.

## Texnik
- Yangi Durable Object `PartnerRunner` (migratsiya `v3`, binding `PARTNER_RUNNER`) — savollarni alarm bilan aniq vaqtda yuboradi.
- Yangi D1 jadvallar: `partner_chats`, `partner_tests`, `partner_polls`, `partner_answers` (kod ularni o'zi yaratadi; `schema.sql` ham yangilandi).
- Kanalda pollar anonim (Telegram talabi), guruhda anonim emas (javoblar hisoblanadi).
- Birinchi deploydan keyin `/set-webhook` ni bir marta chaqiring (guruh buyruqlari ro'yxati yangilanadi).
