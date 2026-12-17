CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    username TEXT DEFAULT '',
    first_name TEXT DEFAULT '',
    points INTEGER DEFAULT 0,
    streak INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    last_active TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    referred_by INTEGER,
    invites INTEGER DEFAULT 0,
    daily_done TEXT,
    reminders INTEGER DEFAULT 1,
    exam_date TEXT,
    exam_name TEXT,
    quiz_alerts INTEGER DEFAULT 0,
    joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
    blocked_at TEXT,
    block_by TEXT DEFAULT '',
    returned_at TEXT,
    block_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quiz_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT,
    mode TEXT,
    title TEXT,
    correct INTEGER DEFAULT 0,
    total INTEGER DEFAULT 0,
    duration REAL DEFAULT 0,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_qr_user ON quiz_results(user_id);
CREATE INDEX IF NOT EXISTS idx_qr_created ON quiz_results(created_at);

CREATE TABLE IF NOT EXISTS mistakes (
    user_id INTEGER NOT NULL,
    qkey TEXT NOT NULL,
    payload TEXT,
    created_at TEXT,
    PRIMARY KEY (user_id, qkey)
);

CREATE TABLE IF NOT EXISTS badges (
    user_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    earned_at TEXT,
    PRIMARY KEY (user_id, code)
);

CREATE TABLE IF NOT EXISTS kv (
    k TEXT PRIMARY KEY,
    v TEXT
);

CREATE TABLE IF NOT EXISTS user_states (
    user_id INTEGER PRIMARY KEY,
    action TEXT NOT NULL,
    data TEXT DEFAULT '{}',
    ts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pending_items (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS classes (
    code TEXT PRIMARY KEY,
    teacher_id INTEGER NOT NULL,
    name TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS class_members (
    code TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT,
    joined_at TEXT,
    PRIMARY KEY (code, user_id)
);

CREATE TABLE IF NOT EXISTS class_tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    title TEXT,
    questions TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS class_results (
    test_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT,
    correct INTEGER,
    total INTEGER,
    duration REAL,
    created_at TEXT,
    PRIMARY KEY (test_id, user_id)
);

CREATE TABLE IF NOT EXISTS channel_tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    questions TEXT,
    duration INTEGER DEFAULT 30,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS channel_results (
    test_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT,
    correct INTEGER,
    total INTEGER,
    duration REAL,
    created_at TEXT,
    PRIMARY KEY (test_id, user_id)
);

CREATE TABLE IF NOT EXISTS poll_map (
    poll_id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

-- ===== v14: yangi jadvallar (xavfsiz qayta ishga tushirish mumkin) =====

-- Foydalanuvchi sozlamalari: auditoriya turi va reytingda ismni yashirish
CREATE TABLE IF NOT EXISTS user_prefs (
    user_id INTEGER PRIMARY KEY,
    audience TEXT DEFAULT '',
    anon INTEGER DEFAULT 0
);

-- Telegram qayta yuborgan update'larni ikki marta ishlamaslik uchun
CREATE TABLE IF NOT EXISTS seen_updates (
    update_id INTEGER PRIMARY KEY,
    ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seen_ts ON seen_updates(ts);

-- Ommaviy xabarlar navbati (Cloudflare bepul tarifidagi 50 so'rov chegarasi uchun bo'lak-bo'lak yuboriladi)
CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    cursor INTEGER DEFAULT 0,
    sent INTEGER DEFAULT 0,
    failed INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    notify_chat INTEGER,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_last_active ON users(last_active);

-- ===== v15: kunlik musobaqalar, oylik reyting, darslar (qayta ishga tushirish xavfsiz) =====

-- Oylik umumiy reyting: har oy uchun alohida qator (oy almashganda reyting o'z-o'zidan 0 dan boshlanadi, hech narsa o'chirilmaydi)
CREATE TABLE IF NOT EXISTS monthly_points (
    month TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    points INTEGER DEFAULT 0,
    PRIMARY KEY (month, user_id)
);
CREATE INDEX IF NOT EXISTS idx_mp_rank ON monthly_points(month, points DESC);

-- Oylik takliflar (oy yakunida "Oy elchisi" e'lon qilinadi)
CREATE TABLE IF NOT EXISTS monthly_invites (
    month TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    n INTEGER DEFAULT 0,
    PRIMARY KEY (month, user_id)
);

-- Kunlik musobaqa savollari: hamma uchun bir xil to'plam (kun + tur bo'yicha bitta qator)
CREATE TABLE IF NOT EXISTS contests (
    day TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT,
    questions TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (day, kind)
);

-- Musobaqa natijalari: har bir foydalanuvchi har kuni har bir turdan bitta reytingli urinish
CREATE TABLE IF NOT EXISTS contest_results (
    day TEXT NOT NULL,
    kind TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT,
    correct INTEGER DEFAULT 0,
    total INTEGER DEFAULT 0,
    score REAL DEFAULT 0,
    duration REAL DEFAULT 0,
    created_at TEXT,
    PRIMARY KEY (day, kind, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cr_rank ON contest_results(day, kind, score DESC, duration ASC);

-- Online darslar: ko'rilgan darslar (jarayon)
CREATE TABLE IF NOT EXISTS lesson_views (
    user_id INTEGER NOT NULL,
    lesson_id TEXT NOT NULL,
    viewed_at TEXT,
    PRIMARY KEY (user_id, lesson_id)
);

-- v18: savollar ombori (fayl hajmi chegarasidan qutulish uchun). Bot jadvalni o'zi ham yaratadi.
CREATE TABLE IF NOT EXISTS bank_questions (
  pk INTEGER PRIMARY KEY AUTOINCREMENT,
  baza TEXT NOT NULL,          -- 'baza' | 'milliy' | 'attest'
  qk TEXT NOT NULL,            -- savol kaliti (takrorni oldini oladi)
  data TEXT NOT NULL,          -- savol JSON ko'rinishida
  created_at INTEGER,
  UNIQUE (baza, qk)
);
CREATE INDEX IF NOT EXISTS idx_bq_baza ON bank_questions(baza);

-- v19: Online dars materiallari (Attestatsiya, BMBA imtihoni, Milliy sertifikat). Bot o'zi ham yaratadi.
CREATE TABLE IF NOT EXISTS lesson_materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bolim TEXT NOT NULL,
  nom TEXT NOT NULL,
  matn TEXT,
  havola TEXT,
  fayl TEXT,
  fayl_turi TEXT,
  created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_lm_bolim ON lesson_materials(bolim);

-- v19: hamkor kanal va guruhlar (o'z kanal/guruhiga test tashlash, kunlik savol, guruh reytingi)
CREATE TABLE IF NOT EXISTS partner_chats (
    chat_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,                 -- 'channel' | 'group'
    title TEXT,
    username TEXT,
    owner_id INTEGER NOT NULL,
    daily INTEGER DEFAULT 1,            -- kunlik savol yoqilganmi
    active INTEGER DEFAULT 1,
    last_daily TEXT DEFAULT '',
    tests_day TEXT DEFAULT '',
    tests_today INTEGER DEFAULT 0,
    created_at INTEGER,
    updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_pc_owner ON partner_chats(owner_id);
CREATE TABLE IF NOT EXISTS partner_tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT NOT NULL,
    owner_id INTEGER,
    base TEXT,
    title TEXT,
    total INTEGER,
    per_sec INTEGER,
    status TEXT DEFAULT 'running',
    created_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_pt_chat ON partner_tests(chat_id, id DESC);
CREATE TABLE IF NOT EXISTS partner_polls (
    poll_id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    job_id INTEGER DEFAULT 0,           -- partner_tests.id (kunlik savol uchun 0)
    correct INTEGER NOT NULL,
    day TEXT,
    sent_ms INTEGER
);
CREATE INDEX IF NOT EXISTS idx_pp_chat ON partner_polls(chat_id, day);
CREATE INDEX IF NOT EXISTS idx_pp_job ON partner_polls(job_id);
CREATE TABLE IF NOT EXISTS partner_answers (
    poll_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT,
    ok INTEGER DEFAULT 0,
    ms INTEGER DEFAULT 0,
    PRIMARY KEY (poll_id, user_id)
);

-- v20: bot qo'shilgan kanal va guruhlar (bot o'zi ham yaratadi)
CREATE TABLE IF NOT EXISTS bot_chats (
  chat_id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, username TEXT, active INTEGER DEFAULT 1, updated_at INTEGER
);
