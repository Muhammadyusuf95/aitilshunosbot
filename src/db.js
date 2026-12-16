import { tashkentDate, tashkentMonth, utcNowStr } from "./config.js";

const V15_DDL = [
  `CREATE TABLE IF NOT EXISTS monthly_points ( month TEXT NOT NULL, user_id INTEGER NOT NULL, points INTEGER DEFAULT 0, PRIMARY KEY (month, user_id) )`,
  `CREATE INDEX IF NOT EXISTS idx_mp_rank ON monthly_points(month, points DESC)`,
  `CREATE TABLE IF NOT EXISTS monthly_invites ( month TEXT NOT NULL, user_id INTEGER NOT NULL, n INTEGER DEFAULT 0, PRIMARY KEY (month, user_id) )`,
  `CREATE TABLE IF NOT EXISTS contests ( day TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, questions TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (day, kind) )`,
  `CREATE TABLE IF NOT EXISTS contest_results ( day TEXT NOT NULL, kind TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT, correct INTEGER DEFAULT 0, total INTEGER DEFAULT 0, score REAL DEFAULT 0, duration REAL DEFAULT 0, created_at TEXT, PRIMARY KEY (day, kind, user_id) )`,
  `CREATE INDEX IF NOT EXISTS idx_cr_rank ON contest_results(day, kind, score DESC, duration ASC)`,
  `CREATE TABLE IF NOT EXISTS lesson_views ( user_id INTEGER NOT NULL, lesson_id TEXT NOT NULL, viewed_at TEXT, PRIMARY KEY (user_id, lesson_id) )`,
  `CREATE TABLE IF NOT EXISTS partner_chats ( chat_id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, username TEXT, owner_id INTEGER NOT NULL, daily INTEGER DEFAULT 1, active INTEGER DEFAULT 1, last_daily TEXT DEFAULT '', tests_day TEXT DEFAULT '', tests_today INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER )`,
  `CREATE INDEX IF NOT EXISTS idx_pc_owner ON partner_chats(owner_id)`,
  `CREATE TABLE IF NOT EXISTS partner_tests ( id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, owner_id INTEGER, base TEXT, title TEXT, total INTEGER, per_sec INTEGER, status TEXT DEFAULT 'running', created_at INTEGER )`,
  `CREATE INDEX IF NOT EXISTS idx_pt_chat ON partner_tests(chat_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS partner_polls ( poll_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, job_id INTEGER DEFAULT 0, correct INTEGER NOT NULL, day TEXT, sent_ms INTEGER )`,
  `CREATE INDEX IF NOT EXISTS idx_pp_chat ON partner_polls(chat_id, day)`,
  `CREATE INDEX IF NOT EXISTS idx_pp_job ON partner_polls(job_id)`,
  `CREATE TABLE IF NOT EXISTS partner_answers ( poll_id TEXT NOT NULL, user_id INTEGER NOT NULL, name TEXT, ok INTEGER DEFAULT 0, ms INTEGER DEFAULT 0, PRIMARY KEY (poll_id, user_id) )`,
];

// blocked_at — bloklagan vaqti (UTC); block_by — 'user' (botni to'xtatgan) yoki 'admin';
// returned_at — qaytgan vaqti (UTC); block_count — necha marta botni to'xtatgan.
const USER_COLS_V16 = [
  ["blocked_at", "TEXT"],
  ["block_by", "TEXT DEFAULT ''"],
  ["returned_at", "TEXT"],
  ["block_count", "INTEGER DEFAULT 0"],
];

export class Database {
  constructor(d1) {
    this.db = d1;
  }

  async one(sql, params = []) {
    const stmt = this.db.prepare(sql).bind(...params);
    return (await stmt.first()) || null;
  }

  async all(sql, params = []) {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.all();
    return res.results || [];
  }

  async run(sql, params = []) {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.run();
    return res.meta?.changes || 0;
  }

  /**
   * v15 jadvallari mavjud bo'lmasa o'zi yaratadi (schema.sql qo'lda ishga tushirilmagan bo'lsa ham bot ishlayveradi).
   * Faqat CREATE TABLE/INDEX IF NOT EXISTS — mavjud ma'lumotga tegmaydi. Har bir Worker nusxasida bir marta bajariladi.
   */
  async ensureSchema(force = false) {
    if (!globalThis.__aitSchemaV15 || force) {
      await this.db.batch(V15_DDL.map(sql => this.db.prepare(sql)));
      globalThis.__aitSchemaV15 = true;
    }
    await this.ensureUserColumns().catch(e => console.error("ensureUserColumns:", e.message));
  }

  /**
   * v16: users jadvaliga «botni to'xtatgan / qaytgan» ustunlari qo'shiladi (mavjud ma'lumotga tegmaydi).
   * D1 da ADD COLUMN IF NOT EXISTS yo'q, shuning uchun avval PRAGMA bilan tekshiriladi.
   */
  async ensureUserColumns() {
    if (globalThis.__aitUserColsV16) return;
    const have = new Set((await this.all("PRAGMA table_info(users)")).map(r => r.name));
    for (const [name, def] of USER_COLS_V16) {
      if (have.has(name)) continue;
      try { await this.run(`ALTER TABLE users ADD COLUMN ${name} ${def}`); }
      catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; }
    }
    globalThis.__aitUserColsV16 = true;
  }

  async getUser(uid) {
    return this.one("SELECT * FROM users WHERE user_id = ?", [Number(uid)]);
  }

  async ensureUser(uid, username = "", firstName = "") {
    await this.run(
      "INSERT INTO users (user_id, username, first_name, points, streak, best_streak, last_active, status) " +
      "VALUES (?, ?, ?, 0, 0, 0, '', 'active') ON CONFLICT (user_id) DO NOTHING",
      [Number(uid), username || "", firstName || ""]
    );
  }

  async touchUser(user, today = null) {
    today = today || tashkentDate();
    const yesterday = tashkentDate(-1);
    const uname = user.username || "";
    const fname = user.first_name || "";
    const row = await this.getUser(user.id);
    if (!row) {
      await this.run(
        "INSERT INTO users (user_id, username, first_name, points, streak, best_streak, last_active, status) " +
        "VALUES (?, ?, ?, 10, 1, 1, ?, 'active') ON CONFLICT (user_id) DO NOTHING",
        [Number(user.id), uname, fname, today]
      );
      await this.addMonthly(user.id, 10);
      return { streak: 1, gained: 10, broken: false, new_day: true, is_new_user: true, prev_streak: 0, points: 10 };
    }
    const last = row.last_active || "";
    let streak = Number(row.streak || 0);
    let points = Number(row.points || 0);
    if (last === today) {
      if (row.status === "blocked" || row.username !== uname || row.first_name !== fname) {
        await this.run(
          "UPDATE users SET username = ?, first_name = ?, status = 'active' WHERE user_id = ?",
          [uname, fname, Number(user.id)]
        );
        await this.noteReturn(row, user.id);
      }
      return { streak, gained: 0, broken: false, new_day: false, is_new_user: false, prev_streak: streak, points };
    }
    const prev = streak;
    let broken = false;
    if (last === yesterday) {
      streak += 1;
    } else {
      broken = Boolean(last) && prev >= 2;
      streak = 1;
    }
    const gained = 10 + 3 * Math.min(streak - 1, 10);
    points += gained;
    const best = Math.max(Number(row.best_streak || 0), streak);
    await this.run(
      "UPDATE users SET username = ?, first_name = ?, points = ?, streak = ?, best_streak = ?, " +
      "last_active = ?, status = 'active' WHERE user_id = ?",
      [uname, fname, points, streak, best, today, Number(user.id)]
    );
    await this.noteReturn(row, user.id);
    await this.addMonthly(user.id, gained);
    return { streak, gained, broken, new_day: true, is_new_user: false, prev_streak: prev, points };
  }

  async addPoints(uid, n) {
    await this.run("UPDATE users SET points = COALESCE(points, 0) + ? WHERE user_id = ?", [Number(n), Number(uid)]);
    await this.addMonthly(uid, n);
    const r = await this.one("SELECT points FROM users WHERE user_id = ?", [Number(uid)]);
    return Number(r?.points || 0);
  }

  /** Oylik reyting balli (jami XP bilan bir vaqtda to'planadi, lekin har oy 0 dan boshlanadi). */
  async addMonthly(uid, n, month = null) {
    const v = Math.round(Number(n) || 0);
    if (!v) return;
    await this.run(
      "INSERT INTO monthly_points (month, user_id, points) VALUES (?, ?, ?) " +
      "ON CONFLICT (month, user_id) DO UPDATE SET points = points + excluded.points",
      [month || tashkentMonth(), Number(uid), v]
    );
  }

  async monthlyBoard(month, limit = 10) {
    return this.all(
      "SELECT m.user_id AS user_id, " +
      "CASE WHEN COALESCE(p.anon, 0) = 1 THEN 'Yashirin ishtirokchi' ELSE COALESCE(NULLIF(u.first_name, ''), 'Foydalanuvchi') END AS name, " +
      "m.points AS points FROM monthly_points m " +
      "JOIN users u ON u.user_id = m.user_id LEFT JOIN user_prefs p ON p.user_id = m.user_id " +
      "WHERE m.month = ? AND m.points > 0 AND u.status != 'blocked' ORDER BY m.points DESC, m.user_id ASC LIMIT ?",
      [month, Number(limit)]
    );
  }

  /** { rank, total, points } — foydalanuvchining shu oydagi o'rni (ball bo'lmasa rank = null). */
  async monthlyRank(uid, month) {
    const me = await this.one("SELECT points FROM monthly_points WHERE month = ? AND user_id = ?", [month, Number(uid)]);
    const total = Number((await this.one("SELECT COUNT(*) AS n FROM monthly_points WHERE month = ? AND points > 0", [month]))?.n || 0);
    if (!me || Number(me.points) <= 0) return { rank: null, total, points: 0 };
    const better = Number((await this.one(
      "SELECT COUNT(*) AS n FROM monthly_points WHERE month = ? AND (points > ? OR (points = ? AND user_id < ?))",
      [month, me.points, me.points, Number(uid)]
    ))?.n || 0);
    return { rank: better + 1, total, points: Number(me.points) };
  }

  async addMonthlyInvite(uid, month = null) {
    await this.run(
      "INSERT INTO monthly_invites (month, user_id, n) VALUES (?, ?, 1) ON CONFLICT (month, user_id) DO UPDATE SET n = n + 1",
      [month || tashkentMonth(), Number(uid)]
    );
  }

  async inviteBoard(month, limit = 3) {
    return this.all(
      "SELECT i.user_id AS user_id, COALESCE(NULLIF(u.first_name, ''), 'Foydalanuvchi') AS name, i.n AS n " +
      "FROM monthly_invites i JOIN users u ON u.user_id = i.user_id WHERE i.month = ? AND i.n > 0 " +
      "ORDER BY i.n DESC, i.user_id ASC LIMIT ?",
      [month, Number(limit)]
    );
  }

  async setStatus(uid, status) {
    await this.run("UPDATE users SET status = ? WHERE user_id = ?", [status, Number(uid)]);
  }

  /** Foydalanuvchi botni bloklab turgan bo'lsa-yu, o'zi yozsa — «qaytdi» deb belgilanadi (admin bloki saqlanadi). */
  async noteReturn(row, uid) {
    if (!row || row.status !== "blocked") return;
    try {
      await this.run(
        "UPDATE users SET returned_at = ?, block_by = '' WHERE user_id = ? AND COALESCE(block_by, '') != 'admin'",
        [utcNowStr(), Number(uid)]
      );
    } catch {}
  }

  /**
   * Botni to'xtatgan/qaytgan foydalanuvchini faollashtiradi. Admin bloklagan bo'lsa tegmaydi.
   * true qaytaradi — agar foydalanuvchi haqiqatan ham «qaytgan» bo'lsa.
   */
  async markReturned(uid) {
    const u = await this.getUser(uid);
    if (!u || u.status !== "blocked" || u.block_by === "admin") return false;
    try {
      await this.run("UPDATE users SET status = 'active', block_by = '', returned_at = ? WHERE user_id = ?", [utcNowStr(), Number(uid)]);
    } catch {
      await this.setStatus(uid, "active");
    }
    return true;
  }

  /** Admin tomonidan bloklash / blokdan chiqarish. */
  async setAdminBlock(uid, on) {
    try {
      if (on) await this.run("UPDATE users SET status = 'blocked', block_by = 'admin', blocked_at = ? WHERE user_id = ?", [utcNowStr(), Number(uid)]);
      else await this.run("UPDATE users SET status = 'active', block_by = '' WHERE user_id = ?", [Number(uid)]);
    } catch {
      await this.setStatus(uid, on ? "blocked" : "active");
    }
  }

  async registerReferral(newUid, inviterUid, bonus = 30) {
    if (Number(newUid) === Number(inviterUid)) return false;
    const me = await this.getUser(newUid);
    const inviter = await this.getUser(inviterUid);
    if (!me || !inviter || me.referred_by) return false;
    await this.run("UPDATE users SET referred_by = ? WHERE user_id = ?", [Number(inviterUid), Number(newUid)]);
    await this.run(
      "UPDATE users SET invites = COALESCE(invites, 0) + 1, points = COALESCE(points, 0) + ? WHERE user_id = ?",
      [bonus, Number(inviterUid)]
    );
    await this.addMonthly(inviterUid, bonus);
    await this.addMonthlyInvite(inviterUid);
    await this.addPoints(newUid, bonus);
    return true;
  }

  async markDailyDone(uid, today = null) {
    await this.run("UPDATE users SET daily_done = ? WHERE user_id = ?", [today || tashkentDate(), Number(uid)]);
  }

  async recordResult(uid, name, mode, title, correct, total, duration) {
    await this.run(
      "INSERT INTO quiz_results (user_id, name, mode, title, correct, total, duration, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [Number(uid), name, mode, String(title || "").slice(0, 120), Number(correct), Number(total), Number(duration), utcNowStr()]
    );
  }

  async leaderboard(period = "all", limit = 25) {
    const since = { week: 7, month: 30 }[period];
    const params = [];
    let where = "";
    if (since) {
      const cutoff = new Date(Date.now() - since * 86400 * 1000).toISOString().replace("T", " ").slice(0, 19);
      where = "WHERE r.created_at >= ?";
      params.push(cutoff);
    }
    params.push(Number(limit));
    return this.all(
      "SELECT r.user_id AS user_id, " +
      "CASE WHEN MAX(COALESCE(p.anon, 0)) = 1 THEN 'Yashirin ishtirokchi' ELSE MAX(r.name) END AS name, " +
      "SUM(r.correct) AS correct, SUM(r.total) AS total, " +
      "COUNT(*) AS tests, SUM(r.duration) AS duration, MAX(u.points) AS points, MAX(u.streak) AS streak " +
      "FROM quiz_results r LEFT JOIN users u ON u.user_id = r.user_id " +
      "LEFT JOIN user_prefs p ON p.user_id = r.user_id " +
      `${where} GROUP BY r.user_id ORDER BY SUM(r.correct) DESC, SUM(r.duration) ASC LIMIT ?`,
      params
    );
  }

  async userRank(uid, period = "all") {
    const rows = await this.leaderboard(period, 5000);
    const idx = rows.findIndex(r => Number(r.user_id) === Number(uid));
    return idx >= 0 ? [idx + 1, rows.length] : [null, rows.length];
  }

  async userStats(uid) {
    const r = (await this.one(
      "SELECT COUNT(*) AS tests, COALESCE(SUM(correct), 0) AS correct, COALESCE(SUM(total), 0) AS total " +
      "FROM quiz_results WHERE user_id = ?",
      [Number(uid)]
    )) || {};
    const best = await this.one(
      "SELECT correct, total FROM quiz_results WHERE user_id = ? AND total >= 5 " +
      "ORDER BY (correct * 1.0 / total) DESC, total DESC LIMIT 1",
      [Number(uid)]
    );
    return {
      tests: Number(r.tests || 0),
      correct: Number(r.correct || 0),
      total: Number(r.total || 0),
      best,
    };
  }

  async summaryCounts() {
    const r = await this.one("SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS p FROM quiz_results");
    return { tests: Number(r?.n || 0), participants: Number(r?.p || 0) };
  }

  async addMistake(uid, qkey, question) {
    await this.run(
      "INSERT INTO mistakes (user_id, qkey, payload, created_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (user_id, qkey) DO UPDATE SET payload = excluded.payload",
      [Number(uid), qkey, JSON.stringify(question), utcNowStr()]
    );
  }

  async removeMistake(uid, qkey) {
    return (await this.run("DELETE FROM mistakes WHERE user_id = ? AND qkey = ?", [Number(uid), qkey])) > 0;
  }

  async countMistakes(uid) {
    const r = await this.one("SELECT COUNT(*) AS n FROM mistakes WHERE user_id = ?", [Number(uid)]);
    return Number(r?.n || 0);
  }

  async getMistakes(uid, limit = 20) {
    const rows = await this.all(
      "SELECT payload FROM mistakes WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
      [Number(uid), Number(limit)]
    );
    const out = [];
    for (const r of rows) {
      try { out.push(JSON.parse(r.payload)); } catch {}
    }
    return out;
  }

  async awardBadge(uid, code) {
    const n = await this.run(
      "INSERT INTO badges (user_id, code, earned_at) VALUES (?, ?, ?) ON CONFLICT (user_id, code) DO NOTHING",
      [Number(uid), code, utcNowStr()]
    );
    return n > 0;
  }

  async getBadges(uid) {
    const rows = await this.all("SELECT code FROM badges WHERE user_id = ? ORDER BY earned_at", [Number(uid)]);
    return rows.map(r => r.code);
  }

  async kvGet(key, def = null) {
    const r = await this.one("SELECT v FROM kv WHERE k = ?", [key]);
    return r ? r.v : def;
  }

  async kvSet(key, val) {
    await this.run(
      "INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v",
      [key, String(val)]
    );
  }

  async kvIncr(key, by = 1) {
    // Atomik: bir vaqtda kelgan so'rovlar sonni yo'qotmaydi
    await this.run(
      "INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = CAST(COALESCE(NULLIF(kv.v, ''), '0') AS INTEGER) + ?",
      [key, String(by), Number(by)]
    );
    return Number((await this.kvGet(key, 0)) || 0);
  }

  async nextCounter(name) {
    return this.kvIncr(`counter:${name}`, 1);
  }

  async setState(uid, action, data = {}) {
    await this.run(
      "INSERT INTO user_states (user_id, action, data, ts) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (user_id) DO UPDATE SET action = excluded.action, data = excluded.data, ts = excluded.ts",
      [Number(uid), action, JSON.stringify(data), Math.floor(Date.now() / 1000)]
    );
  }

  async getState(uid, ttlSec = 1800) {
    const r = await this.one("SELECT action, data, ts FROM user_states WHERE user_id = ?", [Number(uid)]);
    if (!r) return null;
    if (Math.floor(Date.now() / 1000) - Number(r.ts) > ttlSec) {
      await this.clearState(uid);
      return null;
    }
    let data = {};
    try { data = JSON.parse(r.data || "{}"); } catch {}
    return { action: r.action, data, ts: Number(r.ts) };
  }

  async clearState(uid) {
    await this.run("DELETE FROM user_states WHERE user_id = ?", [Number(uid)]);
  }

  async savePending(id, kind, payload) {
    await this.run(
      "INSERT INTO pending_items (id, kind, payload, created_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, payload = excluded.payload, created_at = excluded.created_at",
      [String(id), kind, JSON.stringify(payload), Math.floor(Date.now() / 1000)]
    );
  }

  async getPending(id, maxAgeSec = 86400) {
    const r = await this.one("SELECT kind, payload, created_at FROM pending_items WHERE id = ?", [String(id)]);
    if (!r) return null;
    if (Math.floor(Date.now() / 1000) - Number(r.created_at) > maxAgeSec) return null;
    try {
      return { kind: r.kind, payload: JSON.parse(r.payload) };
    } catch {
      return null;
    }
  }

  async delPending(id) {
    await this.run("DELETE FROM pending_items WHERE id = ?", [String(id)]);
  }

  async setExam(uid, name, dateStr) {
    await this.run("UPDATE users SET exam_name = ?, exam_date = ? WHERE user_id = ?", [name, dateStr, Number(uid)]);
  }

  async setReminders(uid, on) {
    await this.run("UPDATE users SET reminders = ? WHERE user_id = ?", [on ? 1 : 0, Number(uid)]);
  }

  async setQuizAlerts(uid, on) {
    await this.run("UPDATE users SET quiz_alerts = ? WHERE user_id = ?", [on ? 1 : 0, Number(uid)]);
  }

  async usersForQuizAlert() {
    return this.all("SELECT user_id, first_name FROM users WHERE status != 'blocked' AND COALESCE(quiz_alerts, 0) = 1");
  }

  async usersForReminder(dates) {
    const marks = dates.map(() => "?").join(",");
    return this.all(
      "SELECT user_id, first_name, streak, last_active, exam_name, exam_date FROM users " +
      `WHERE status != 'blocked' AND COALESCE(reminders, 1) = 1 AND last_active IN (${marks})`,
      dates
    );
  }

  async createClass(code, teacherId, name) {
    await this.run(
      "INSERT INTO classes (code, teacher_id, name, created_at) VALUES (?, ?, ?, ?)",
      [code, Number(teacherId), name.slice(0, 60), utcNowStr()]
    );
  }

  async getClass(code) {
    return this.one("SELECT * FROM classes WHERE code = ?", [code]);
  }

  async teacherClasses(teacherId) {
    return this.all(
      "SELECT c.code AS code, c.name AS name, (SELECT COUNT(*) FROM class_members m WHERE m.code = c.code) AS members " +
      "FROM classes c WHERE c.teacher_id = ? ORDER BY c.created_at DESC",
      [Number(teacherId)]
    );
  }

  async studentClasses(uid) {
    return this.all(
      "SELECT c.code AS code, c.name AS name FROM class_members m JOIN classes c ON c.code = m.code " +
      "WHERE m.user_id = ? ORDER BY m.joined_at DESC",
      [Number(uid)]
    );
  }

  async joinClass(code, uid, name) {
    return (await this.run(
      "INSERT INTO class_members (code, user_id, name, joined_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (code, user_id) DO NOTHING",
      [code, Number(uid), name, utcNowStr()]
    )) > 0;
  }

  async classMembers(code) {
    return this.all("SELECT user_id, name FROM class_members WHERE code = ? ORDER BY joined_at", [code]);
  }

  async addClassTest(code, title, questions) {
    await this.run(
      "INSERT INTO class_tests (code, title, questions, created_at) VALUES (?, ?, ?, ?)",
      [code, title.slice(0, 100), JSON.stringify(questions), utcNowStr()]
    );
    const r = await this.one("SELECT MAX(id) AS id FROM class_tests WHERE code = ?", [code]);
    return Number(r.id);
  }

  async getClassTest(testId) {
    const r = await this.one("SELECT * FROM class_tests WHERE id = ?", [Number(testId)]);
    if (r) r.questions = JSON.parse(r.questions);
    return r;
  }

  async classTests(code, limit = 5) {
    return this.all(
      "SELECT id, title, created_at FROM class_tests WHERE code = ? ORDER BY id DESC LIMIT ?",
      [code, Number(limit)]
    );
  }

  async saveClassResult(testId, uid, name, correct, total, duration) {
    return (await this.run(
      "INSERT INTO class_results (test_id, user_id, name, correct, total, duration, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (test_id, user_id) DO NOTHING",
      [Number(testId), Number(uid), name, Number(correct), Number(total), Number(duration), utcNowStr()]
    )) > 0;
  }

  async classTestResults(testId) {
    return this.all(
      "SELECT user_id, name, correct, total, duration FROM class_results WHERE test_id = ? " +
      "ORDER BY correct DESC, duration ASC",
      [Number(testId)]
    );
  }

  async hasClassResult(testId, uid) {
    return Boolean(await this.one("SELECT 1 AS x FROM class_results WHERE test_id = ? AND user_id = ?", [Number(testId), Number(uid)]));
  }

  async addChannelTest(title, questions, duration) {
    await this.run(
      "INSERT INTO channel_tests (title, questions, duration, created_at) VALUES (?, ?, ?, ?)",
      [title.slice(0, 100), JSON.stringify(questions), Number(duration), utcNowStr()]
    );
    const r = await this.one("SELECT MAX(id) AS id FROM channel_tests");
    return Number(r.id);
  }

  async getChannelTest(tid) {
    const r = await this.one("SELECT * FROM channel_tests WHERE id = ?", [Number(tid)]);
    if (r) r.questions = JSON.parse(r.questions);
    return r;
  }

  async recentChannelTests(limit = 8) {
    return this.all("SELECT id, title, created_at FROM channel_tests ORDER BY id DESC LIMIT ?", [Number(limit)]);
  }

  async saveChannelResult(tid, uid, name, correct, total, duration) {
    return (await this.run(
      "INSERT INTO channel_results (test_id, user_id, name, correct, total, duration, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (test_id, user_id) DO NOTHING",
      [Number(tid), Number(uid), name, Number(correct), Number(total), Number(duration), utcNowStr()]
    )) > 0;
  }

  async channelBoard(tid, limit = 10) {
    return this.all(
      "SELECT user_id, name, correct, total, duration FROM channel_results WHERE test_id = ? " +
      "ORDER BY correct DESC, duration ASC LIMIT ?",
      [Number(tid), Number(limit)]
    );
  }

  async channelCount(tid) {
    const r = await this.one("SELECT COUNT(*) AS n FROM channel_results WHERE test_id = ?", [Number(tid)]);
    return Number(r?.n || 0);
  }

  async channelRank(tid, uid) {
    const me = await this.one(
      "SELECT correct, duration FROM channel_results WHERE test_id = ? AND user_id = ?",
      [Number(tid), Number(uid)]
    );
    if (!me) return null;
    const better = await this.one(
      "SELECT COUNT(*) AS n FROM channel_results WHERE test_id = ? " +
      "AND (correct > ? OR (correct = ? AND duration < ?))",
      [Number(tid), me.correct, me.correct, me.duration]
    );
    return { rank: Number(better.n) + 1, correct: Number(me.correct), duration: Number(me.duration) };
  }

  async userCounts() {
    const total = Number((await this.one("SELECT COUNT(*) AS n FROM users"))?.n || 0);
    const blocked = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE status = 'blocked'"))?.n || 0);
    const today = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE last_active = ?", [tashkentDate()]))?.n || 0);
    const weekCut = tashkentDate(-6);
    const week = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE last_active >= ?", [weekCut]))?.n || 0);
    // v16: batafsil hisob (faqat admin panelida ko'rinadi)
    let left = blocked, adminBlocked = 0, returned = 0, returnedWeek = 0, leftWeek = 0;
    try {
      const cut = new Date(Date.now() - 7 * 86400 * 1000).toISOString().replace("T", " ").slice(0, 19);
      adminBlocked = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE status = 'blocked' AND block_by = 'admin'"))?.n || 0);
      left = blocked - adminBlocked;
      returned = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE COALESCE(returned_at, '') != ''"))?.n || 0);
      returnedWeek = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE COALESCE(returned_at, '') >= ? AND COALESCE(returned_at, '') != ''", [cut]))?.n || 0);
      leftWeek = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE status = 'blocked' AND COALESCE(blocked_at, '') >= ? AND COALESCE(blocked_at, '') != ''", [cut]))?.n || 0);
    } catch {}
    return { total, blocked, active: total - blocked, today, week, left, adminBlocked, returned, returnedWeek, leftWeek };
  }

  async usersPage(page, perPage = 8) {
    return this.all(
      "SELECT user_id, username, first_name, points, streak, status FROM users " +
      "ORDER BY points DESC, user_id DESC LIMIT ? OFFSET ?",
      [Number(perPage), Number(page * perPage)]
    );
  }

  async allUserIds(onlyActive = true) {
    const sql = "SELECT user_id FROM users" + (onlyActive ? " WHERE status != 'blocked'" : "");
    return (await this.all(sql)).map(r => r.user_id);
  }

  async exportUsers() {
    return this.all(
      "SELECT user_id, username, first_name, points, streak, best_streak, status, last_active, invites " +
      "FROM users ORDER BY points DESC"
    );
  }

  async mapPoll(pollId, chatId) {
    await this.run(
      "INSERT INTO poll_map (poll_id, chat_id, created_at) VALUES (?, ?, ?) " +
      "ON CONFLICT (poll_id) DO UPDATE SET chat_id = excluded.chat_id, created_at = excluded.created_at",
      [String(pollId), String(chatId), Math.floor(Date.now() / 1000)]
    );
  }

  async getPollChat(pollId) {
    const r = await this.one("SELECT chat_id FROM poll_map WHERE poll_id = ?", [String(pollId)]);
    return r ? r.chat_id : null;
  }

  // ===== v14: sozlamalar =====
  async getPrefs(uid) {
    return (await this.one("SELECT audience, anon FROM user_prefs WHERE user_id = ?", [Number(uid)])) || { audience: "", anon: 0 };
  }

  async setAudience(uid, audience) {
    await this.run(
      "INSERT INTO user_prefs (user_id, audience) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET audience = excluded.audience",
      [Number(uid), String(audience).slice(0, 20)]
    );
  }

  async setAnon(uid, on) {
    await this.run(
      "INSERT INTO user_prefs (user_id, anon) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET anon = excluded.anon",
      [Number(uid), on ? 1 : 0]
    );
  }

  /** Reyting ro'yxatida foydalanuvchi ismini yashirish/ko'rsatish uchun nom. */
  async pointsBoard(limit = 20) {
    return this.all(
      "SELECT u.user_id AS user_id, CASE WHEN COALESCE(p.anon, 0) = 1 THEN 'Yashirin ishtirokchi' ELSE u.first_name END AS first_name, " +
      "u.points AS points, u.streak AS streak FROM users u LEFT JOIN user_prefs p ON p.user_id = u.user_id " +
      "WHERE u.status != 'blocked' ORDER BY u.points DESC LIMIT ?",
      [Number(limit)]
    );
  }

  // ===== v14: ommaviy statistika =====
  /**
   * Ommaviy statistika. mode = "total" (standart): bot bilan tanishgan JAMI foydalanuvchilar — kanal a'zolari soni kabi
   * barqaror son; bloklaganlar soni hech qachon ochilmaydi. mode = "active": faqat hozir faollar.
   */
  async publicCounts(mode = "total") {
    const where = mode === "active" ? " WHERE status != 'blocked'" : "";
    const total = Number((await this.one("SELECT COUNT(*) AS n FROM users" + where))?.n || 0);
    const week = Number((await this.one("SELECT COUNT(*) AS n FROM users WHERE last_active >= ? AND status != 'blocked'", [tashkentDate(-6)]))?.n || 0);
    const t = await this.one("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS q FROM quiz_results");
    return { users: total, weekly: week, tests: Number(t?.n || 0), answers: Number(t?.q || 0) };
  }

  // ===== v14: foydalanuvchi ma'lumotlarini o'chirish (/ochirish) =====
  async deleteUserData(uid) {
    const id = Number(uid);
    const stmts = [
      ["DELETE FROM quiz_results WHERE user_id = ?", [id]],
      ["DELETE FROM mistakes WHERE user_id = ?", [id]],
      ["DELETE FROM badges WHERE user_id = ?", [id]],
      ["DELETE FROM user_states WHERE user_id = ?", [id]],
      ["DELETE FROM class_members WHERE user_id = ?", [id]],
      ["DELETE FROM class_results WHERE user_id = ?", [id]],
      ["DELETE FROM channel_results WHERE user_id = ?", [id]],
      ["DELETE FROM contest_results WHERE user_id = ?", [id]],
      ["DELETE FROM monthly_points WHERE user_id = ?", [id]],
      ["DELETE FROM monthly_invites WHERE user_id = ?", [id]],
      ["DELETE FROM lesson_views WHERE user_id = ?", [id]],
      ["DELETE FROM user_prefs WHERE user_id = ?", [id]],
      // Blok/ogohlantirish yozuvlari saqlanadi (o'chirish orqali jazodan qochib bo'lmasin)
      ["DELETE FROM kv WHERE (k LIKE ? OR k LIKE ?) AND k NOT LIKE 'block:%' AND k NOT LIKE 'strikes:%'", [`%:${id}`, `%:${id}:%`]],
      ["UPDATE users SET referred_by = NULL WHERE referred_by = ?", [id]],
      ["DELETE FROM users WHERE user_id = ?", [id]],
    ];
    await this.db.batch(stmts.map(([sql, p]) => this.db.prepare(sql).bind(...p)));
  }

  // ===== v14: ommaviy xabar navbati =====
  async createJob(kind, payload, notifyChat = null) {
    const r = await this.db
      .prepare("INSERT INTO jobs (kind, payload, notify_chat, created_at) VALUES (?, ?, ?, ?)")
      .bind(kind, JSON.stringify(payload), notifyChat, Math.floor(Date.now() / 1000))
      .run();
    return r.meta?.last_row_id || null;
  }

  async nextJob() {
    return this.one("SELECT * FROM jobs WHERE status = 'pending' ORDER BY id LIMIT 1");
  }

  async updateJob(id, cursor, sent, failed, status = "pending") {
    await this.run("UPDATE jobs SET cursor = ?, sent = ?, failed = ?, status = ? WHERE id = ?", [cursor, sent, failed, status, id]);
  }

  async userIdsAfter(cursor, limit, filter = "all", dates = []) {
    let where = "user_id > ? AND status != 'blocked'";
    const params = [Number(cursor)];
    if (filter === "quiz_alert") where += " AND COALESCE(quiz_alerts, 0) = 1";
    if (filter === "reminder") {
      where += " AND COALESCE(reminders, 1) = 1";
      if (dates.length) {
        where += ` AND last_active IN (${dates.map(() => "?").join(",")})`;
        params.push(...dates);
      }
    }
    params.push(Number(limit));
    return this.all(`SELECT user_id, first_name, streak FROM users WHERE ${where} ORDER BY user_id LIMIT ?`, params);
  }

  /** Navbatdagi bo'lakni "egallash": faqat bitta ishchi bir xil bo'lakni yuboradi (takroriy xabarlardan himoya). */
  async claimJobBatch(id, fromCursor, toCursor) {
    const n = await this.run("UPDATE jobs SET cursor = ? WHERE id = ? AND cursor = ? AND status = 'pending'", [toCursor, id, fromCursor]);
    return n > 0;
  }

  /** Botni to'xtatgan (yoki yetkazib bo'lmaydigan) foydalanuvchilarni belgilaydi; sanasi va soni yoziladi. */
  async blockMany(ids, by = "user") {
    if (!ids.length) return;
    const nums = ids.map(Number);
    const marks = nums.map(() => "?").join(",");
    try {
      await this.run(
        "UPDATE users SET status = 'blocked', block_by = ?, blocked_at = ?, block_count = COALESCE(block_count, 0) + 1 " +
        `WHERE user_id IN (${marks}) AND COALESCE(status, 'active') != 'blocked'`,
        [by, utcNowStr(), ...nums]
      );
    } catch {
      await this.run(`UPDATE users SET status = 'blocked' WHERE user_id IN (${marks})`, nums);
    }
  }

  // ===== v15: kunlik musobaqalar =====
  async getContest(day, kind) {
    const r = await this.one("SELECT day, kind, title, questions FROM contests WHERE day = ? AND kind = ?", [day, kind]);
    if (!r) return null;
    try { r.questions = JSON.parse(r.questions); } catch { return null; }
    return r;
  }

  /** Savollar to'plamini bir marta yozadi (parallel so'rovlarda ham bir xil to'plam qoladi). */
  async saveContest(day, kind, title, questions) {
    await this.run(
      "INSERT INTO contests (day, kind, title, questions, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (day, kind) DO NOTHING",
      [day, kind, String(title || "").slice(0, 120), JSON.stringify(questions), Math.floor(Date.now() / 1000)]
    );
  }

  async contestKeysUsed(day) {
    const rows = await this.all("SELECT questions FROM contests WHERE day = ?", [day]);
    const out = [];
    for (const r of rows) {
      try { for (const q of JSON.parse(r.questions)) out.push(q.question); } catch {}
    }
    return out;
  }

  async getContestResult(day, kind, uid) {
    return this.one(
      "SELECT correct, total, score, duration FROM contest_results WHERE day = ? AND kind = ? AND user_id = ?",
      [day, kind, Number(uid)]
    );
  }

  /** true = yangi natija yozildi; false = bu kun uchun allaqachon bor. */
  async saveContestResult(day, kind, uid, name, correct, total, score, duration) {
    return (await this.run(
      "INSERT INTO contest_results (day, kind, user_id, name, correct, total, score, duration, created_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (day, kind, user_id) DO NOTHING",
      [day, kind, Number(uid), String(name || "").slice(0, 60), Number(correct), Number(total), Number(score), Number(duration), utcNowStr()]
    )) > 0;
  }

  async contestBoard(day, kind, limit = 10) {
    return this.all(
      "SELECT r.user_id AS user_id, " +
      "CASE WHEN COALESCE(p.anon, 0) = 1 THEN 'Yashirin ishtirokchi' ELSE COALESCE(NULLIF(r.name, ''), 'Foydalanuvchi') END AS name, " +
      "r.correct AS correct, r.total AS total, r.score AS score, r.duration AS duration " +
      "FROM contest_results r LEFT JOIN user_prefs p ON p.user_id = r.user_id " +
      "WHERE r.day = ? AND r.kind = ? ORDER BY r.score DESC, r.duration ASC, r.user_id ASC LIMIT ?",
      [day, kind, Number(limit)]
    );
  }

  async contestCount(day, kind) {
    return Number((await this.one("SELECT COUNT(*) AS n FROM contest_results WHERE day = ? AND kind = ?", [day, kind]))?.n || 0);
  }

  async contestRank(day, kind, uid) {
    const me = await this.getContestResult(day, kind, uid);
    if (!me) return null;
    const better = Number((await this.one(
      "SELECT COUNT(*) AS n FROM contest_results WHERE day = ? AND kind = ? AND (score > ? OR (score = ? AND duration < ?))",
      [day, kind, me.score, me.score, me.duration]
    ))?.n || 0);
    return { rank: better + 1, score: Number(me.score), correct: Number(me.correct), total: Number(me.total), duration: Number(me.duration) };
  }

  // ===== v15: online darslar =====
  /** true = bu dars birinchi marta ochildi. */
  async markLessonViewed(uid, lessonId) {
    return (await this.run(
      "INSERT INTO lesson_views (user_id, lesson_id, viewed_at) VALUES (?, ?, ?) ON CONFLICT (user_id, lesson_id) DO NOTHING",
      [Number(uid), String(lessonId).slice(0, 80), utcNowStr()]
    )) > 0;
  }

  async lessonsViewed(uid) {
    const rows = await this.all("SELECT lesson_id FROM lesson_views WHERE user_id = ?", [Number(uid)]);
    return new Set(rows.map(r => r.lesson_id));
  }

  // ===== v19: hamkor kanal va guruhlar =====
  async partnerGet(chatId) {
    return this.one("SELECT * FROM partner_chats WHERE chat_id = ?", [String(chatId)]);
  }

  async partnersOf(ownerId) {
    return this.all("SELECT * FROM partner_chats WHERE owner_id = ? AND active = 1 ORDER BY created_at DESC LIMIT 30", [Number(ownerId)]);
  }

  /** Kanal/guruhni ulaydi (yoki qayta faollashtiradi). Mavjud faol yozuvning egasi setOwner bo'lmasa o'zgarmaydi. */
  async partnerUpsert({ chat_id, kind, title = "", username = "", owner_id }, setOwner = false) {
    const now = Math.floor(Date.now() / 1000);
    const cur = await this.partnerGet(chat_id);
    if (!cur) {
      await this.run(
        "INSERT INTO partner_chats (chat_id, kind, title, username, owner_id, daily, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)",
        [String(chat_id), kind, String(title).slice(0, 120), String(username || "").slice(0, 64), Number(owner_id), now, now]
      );
      return { created: true };
    }
    const owner = (setOwner || !cur.active) ? Number(owner_id) : Number(cur.owner_id);
    await this.run(
      "UPDATE partner_chats SET kind = ?, title = ?, username = ?, owner_id = ?, active = 1, updated_at = ? WHERE chat_id = ?",
      [kind, String(title).slice(0, 120), String(username || "").slice(0, 64), owner, now, String(chat_id)]
    );
    return { created: false, reactivated: !cur.active };
  }

  async partnerSetDaily(chatId, on) {
    await this.run("UPDATE partner_chats SET daily = ?, updated_at = ? WHERE chat_id = ?", [on ? 1 : 0, Math.floor(Date.now() / 1000), String(chatId)]);
  }

  async partnerDeactivate(chatId) {
    await this.run("UPDATE partner_chats SET active = 0, updated_at = ? WHERE chat_id = ?", [Math.floor(Date.now() / 1000), String(chatId)]);
  }

  async partnerCount() {
    const r = await this.one("SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN kind = 'channel' THEN 1 ELSE 0 END), 0) AS ch FROM partner_chats WHERE active = 1");
    return { total: Number(r?.n || 0), channels: Number(r?.ch || 0) };
  }

  /** Bugungi kunlik savol hali yuborilmagan faol kanal/guruhlar. */
  async partnerDailyDue(today, limit = 8) {
    return this.all(
      "SELECT * FROM partner_chats WHERE active = 1 AND daily = 1 AND COALESCE(last_daily, '') != ? ORDER BY chat_id LIMIT ?",
      [today, Number(limit)]
    );
  }

  /** true = bugungi kunlik savolni yuborish huquqi shu ishchiga berildi (takroriy yuborishdan himoya). */
  async partnerClaimDaily(chatId, today) {
    return (await this.run(
      "UPDATE partner_chats SET last_daily = ? WHERE chat_id = ? AND COALESCE(last_daily, '') != ?",
      [today, String(chatId), today]
    )) > 0;
  }

  /** Kuniga maxPerDay tadan ko'p test yuborib bo'lmaydi. true = ruxsat berildi va hisobga olindi. */
  async partnerClaimTest(chatId, today, maxPerDay) {
    return (await this.run(
      "UPDATE partner_chats SET tests_today = CASE WHEN COALESCE(tests_day, '') = ? THEN COALESCE(tests_today, 0) + 1 ELSE 1 END, tests_day = ? " +
      "WHERE chat_id = ? AND (COALESCE(tests_day, '') != ? OR COALESCE(tests_today, 0) < ?)",
      [today, today, String(chatId), today, Number(maxPerDay)]
    )) > 0;
  }

  async partnerTestAdd(chatId, ownerId, base, title, total, perSec) {
    const r = await this.db
      .prepare("INSERT INTO partner_tests (chat_id, owner_id, base, title, total, per_sec, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'running', ?)")
      .bind(String(chatId), Number(ownerId), String(base), String(title).slice(0, 100), Number(total), Number(perSec), Math.floor(Date.now() / 1000))
      .run();
    return Number(r.meta?.last_row_id || 0);
  }

  async partnerTestStatus(id, status) {
    await this.run("UPDATE partner_tests SET status = ? WHERE id = ?", [status, Number(id)]);
  }

  async partnerRecentTests(chatId, limit = 5) {
    return this.all("SELECT id, base, title, total, per_sec, status, created_at FROM partner_tests WHERE chat_id = ? ORDER BY id DESC LIMIT ?", [String(chatId), Number(limit)]);
  }

  async partnerPollAdd(pollId, chatId, jobId, correct, day, sentMs) {
    await this.run(
      "INSERT INTO partner_polls (poll_id, chat_id, job_id, correct, day, sent_ms) VALUES (?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (poll_id) DO UPDATE SET chat_id = excluded.chat_id, job_id = excluded.job_id, correct = excluded.correct, day = excluded.day, sent_ms = excluded.sent_ms",
      [String(pollId), String(chatId), Number(jobId || 0), Number(correct), day, Number(sentMs)]
    );
  }

  async partnerPoll(pollId) {
    return this.one("SELECT poll_id, chat_id, job_id, correct, day, sent_ms FROM partner_polls WHERE poll_id = ?", [String(pollId)]);
  }

  /** Guruh a'zosining javobi: bir poll — bir javob (qayta belgilash hisobga olinmaydi). */
  async partnerAnswer(pollId, uid, name, ok, ms) {
    return (await this.run(
      "INSERT INTO partner_answers (poll_id, user_id, name, ok, ms) VALUES (?, ?, ?, ?, ?) ON CONFLICT (poll_id, user_id) DO NOTHING",
      [String(pollId), Number(uid), String(name || "").slice(0, 60), ok ? 1 : 0, Math.max(0, Math.min(600000, Math.round(Number(ms) || 0)))]
    )) > 0;
  }

  /** Bitta test natijalari: ko'p to'g'ri javob, teng bo'lsa — tezroq. */
  async partnerJobBoard(jobId, limit = 10) {
    return this.all(
      "SELECT a.user_id AS user_id, MAX(a.name) AS name, SUM(a.ok) AS correct, COUNT(*) AS answered, SUM(a.ms) AS ms " +
      "FROM partner_answers a JOIN partner_polls p ON p.poll_id = a.poll_id WHERE p.job_id = ? " +
      "GROUP BY a.user_id ORDER BY correct DESC, ms ASC LIMIT ?",
      [Number(jobId), Number(limit)]
    );
  }

  async partnerJobPlayers(jobId) {
    const r = await this.one(
      "SELECT COUNT(DISTINCT a.user_id) AS n FROM partner_answers a JOIN partner_polls p ON p.poll_id = a.poll_id WHERE p.job_id = ?",
      [Number(jobId)]
    );
    return Number(r?.n || 0);
  }

  /** Guruhning oylik reytingi (kunlik savol + testlar): month = «2026-12». */
  async partnerMonthBoard(chatId, month, limit = 10) {
    return this.all(
      "SELECT a.user_id AS user_id, MAX(a.name) AS name, SUM(a.ok) AS correct, COUNT(*) AS answered, SUM(a.ms) AS ms " +
      "FROM partner_answers a JOIN partner_polls p ON p.poll_id = a.poll_id WHERE p.chat_id = ? AND p.day LIKE ? " +
      "GROUP BY a.user_id ORDER BY correct DESC, ms ASC LIMIT ?",
      [String(chatId), `${month}%`, Number(limit)]
    );
  }

  /** Eski poll va javoblarni tozalaydi (reyting uchun joriy va o'tgan oy yetarli). */
  async partnerPurge(beforeDay) {
    await this.run("DELETE FROM partner_answers WHERE poll_id IN (SELECT poll_id FROM partner_polls WHERE day < ?)", [beforeDay]);
    await this.run("DELETE FROM partner_polls WHERE day < ?", [beforeDay]);
  }

  /** Test ishga tushmay qolsa, kunlik limitdan olingan o'rin qaytariladi. */
  async partnerRefundTest(chatId, today) {
    await this.run(
      "UPDATE partner_chats SET tests_today = MAX(0, COALESCE(tests_today, 0) - 1) WHERE chat_id = ? AND COALESCE(tests_day, '') = ?",
      [String(chatId), today]
    );
  }

  /** Kunlik savolni yuborib bo'lmasa, keyingi daqiqada qayta urinish uchun «yuborildi» belgisi olib tashlanadi. */
  async partnerUnclaimDaily(chatId, today) {
    await this.run("UPDATE partner_chats SET last_daily = '' WHERE chat_id = ? AND last_daily = ?", [String(chatId), today]);
  }
}
