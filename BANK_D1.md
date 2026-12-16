# Savollar ombori (D1) — v18

Savollar endi fayl (`src/data/*.json`) bilan bir qatorda **D1** dagi `bank_questions` jadvalida ham saqlanadi.
Bot ikkalasini birlashtiradi, takroriy savollar bir marta hisoblanadi. Jadval bot ishga tushganda o'zi yaratiladi.

Uch baza: `baza` (asosiy), `milliy` (Milliy sertifikat), `attest` (Attestatsiya).

## Admin buyruqlari (faqat ADMIN_ID)

| Buyruq | Vazifasi |
|---|---|
| `/import milliy` | Fayldagi savollarni D1 ga ko'chiradi. Katta bo'lsa, "davom ettirish" deb chiqadi — buyruqni qayta yuboring. |
| JSON hujjat + izoh `/import baza` | Yangi savollar faylini (masalan, butun kitob) to'g'ridan-to'g'ri D1 ga qo'shadi. Fayl hajmi 2 MB dan katta bo'lishi mumkin (Telegram chegarasi — 20 MB). |
| `/addtest milliy Fonetika` + savol | Bitta savol qo'shish (format pastda). |
| `/testlar` | Har bir bazada: faylda nechta, D1 da nechta. |
| `/reload` | D1 dagi savollarni to'liq qayta yuklaydi (Console orqali tahrirlash/o'chirishdan keyin). |

### /addtest formati
```
/addtest milliy Fonetika
Qaysi so'zda ... ?
A) birinchi
B) ikkinchi
C) uchinchi
D) to'rtinchi
Javob: B
Izoh: ixtiyoriy
```
`baza` da 4 tagacha, `milliy`/`attest` da 6 tagacha variant mumkin.

### JSON fayl formati
Savollar ro'yxati yoki `{"tests": [...]}`:
```json
[{"id": 1, "bolim": "Fonetika", "question": "...", "options": ["a","b","c","d"], "correct_option_id": 1, "explanation": "..."}]
```

## Eski savollarni ko'chirish (bir martalik)
1. Zipni GitHub ga yuklang, deploy tugashini kuting.
2. Botda: `/import milliy`, `/import attest`, `/import baza` (har biri "✅" yoki "davom ettirish" deguncha).
3. `/testlar` — "faylda" va "D1 da" sonlari teng bo'lishi kerak.
4. Shundan keyin yangi savollarni faqat D1 ga qo'shasiz; JSON fayllarga tegish shart emas.

## Eslatmalar
- Yangi savol botda 45 soniya ichida hamma nusxada ko'rinadi (admin buyrug'idan keyin — darhol).
- Bitta savolni tahrirlash/o'chirish: D1 Console da `UPDATE`/`DELETE ... FROM bank_questions`, so'ng botda `/reload`.
- Eski `tests` jadvali (qo'lda yaratilgan) ishlatilmaydi — bo'sh qolsa zarar yo'q, xohlasangiz `DROP TABLE tests;`.
