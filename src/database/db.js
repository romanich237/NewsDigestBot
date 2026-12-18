const Database = require('better-sqlite3');
const path = require('path');
const { tokenize } = require('../utils');

class AppDatabase {
  constructor(file = path.join(__dirname, '../../data.db')) {
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
    this.migrate();
    this.cacheGet = this.db.prepare('SELECT text FROM article_cache WHERE url=? AND expires_at>?');
    this.cachePut = this.db.prepare('INSERT INTO article_cache VALUES (?,?,?) ON CONFLICT(url) DO UPDATE SET text=excluded.text,expires_at=excluded.expires_at');
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS event_posts (
        chat_id TEXT NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
        message_id INTEGER NOT NULL, root_id INTEGER NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY(chat_id,url)
      );
      CREATE INDEX IF NOT EXISTS idx_event_posts_date ON event_posts(chat_id,created_at);
      CREATE TABLE IF NOT EXISTS model_health (
        model_key TEXT PRIMARY KEY, state TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS published_news (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        url TEXT,
        published_at TEXT NOT NULL,
        inserted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_published_news_date ON published_news(published_at);
      CREATE INDEX IF NOT EXISTS idx_published_news_url ON published_news(url);

      CREATE TABLE IF NOT EXISTS preview_news (
        url TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        seen_at INTEGER NOT NULL,
        rejected INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_preview_news_seen ON preview_news(seen_at);

      CREATE TABLE IF NOT EXISTS api_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        service TEXT NOT NULL,
        operation TEXT NOT NULL,
        requests INTEGER NOT NULL DEFAULT 1,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_usd REAL NOT NULL DEFAULT 0,
        estimated_rub REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_api_usage_service_date ON api_usage(service, created_at);

      CREATE INDEX IF NOT EXISTS idx_api_usage_date ON api_usage(created_at);
      CREATE INDEX IF NOT EXISTS idx_api_usage_budget ON api_usage(service,operation,created_at);
      CREATE TABLE IF NOT EXISTS article_cache(url TEXT PRIMARY KEY,text TEXT NOT NULL,expires_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_article_cache_expiry ON article_cache(expires_at);
      CREATE TABLE IF NOT EXISTS publication_state (
        chat_id TEXT PRIMARY KEY,
        sent_at INTEGER NOT NULL,
        next_at INTEGER NOT NULL,
        min REAL NOT NULL,
        max REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS social_outbox (
        id TEXT PRIMARY KEY, dedup_key TEXT UNIQUE NOT NULL, target TEXT NOT NULL,
        body TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        next_at INTEGER NOT NULL DEFAULT 0, sent_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_social_pending ON social_outbox(target,sent_at,next_at);
      CREATE TABLE IF NOT EXISTS bot_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        chat_id TEXT,
        user_id TEXT,
        details TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_bot_events_date ON bot_events(created_at);
    `);
  }

  eventHistory(chatId){
    return this.db.prepare("SELECT url,title,description,root_id AS message_id,root_id FROM event_posts WHERE chat_id=? AND created_at>? ORDER BY created_at DESC LIMIT 40").all(String(chatId),Date.now()-7*86400000);
  }
  rememberEvent(chatId,entry,messageId){
    if(!Number.isInteger(messageId)||!entry.item.url)return;
    this.db.prepare("INSERT OR IGNORE INTO event_posts VALUES(?,?,?,?,?,?,?)").run(String(chatId),entry.item.url,entry.title,String(entry.summary||"").slice(0,1800),messageId,entry.item.eventRoot||messageId,Date.now());
  }
  modelHealth(key) {
    const row=this.db.prepare("SELECT state FROM model_health WHERE model_key=?").get(key);
    return row ? JSON.parse(row.state) : null;
  }
  saveModelHealth(key,state) {
    this.db.prepare("INSERT INTO model_health VALUES (?,?) ON CONFLICT(model_key) DO UPDATE SET state=excluded.state").run(key,JSON.stringify(state));
  }
  enqueueSocial(row) {
    this.db.prepare("INSERT OR IGNORE INTO social_outbox(id,dedup_key,target,body) VALUES(?,?,?,?)").run(row.id,row.key,row.target,row.body);
  }
  pendingSocial(target) {
    return this.db.prepare("SELECT * FROM social_outbox WHERE target=? AND sent_at IS NULL AND next_at<=? ORDER BY rowid LIMIT 20").all(target,Date.now());
  }
  finishSocial(id) {
    this.db.prepare("UPDATE social_outbox SET sent_at=?,body='' WHERE id=?").run(Date.now(),id);
  }
  retrySocial(id,next) {
    this.db.prepare("UPDATE social_outbox SET attempts=attempts+1,next_at=? WHERE id=?").run(next,id);
  }
  getArticle(url) { return this.cacheGet.get(url,Date.now())?.text; }
  cacheArticles(rows) {
    this.db.transaction(items => { for(const r of items) this.cachePut.run(r.url,r.text,Date.now()+r.ttl); })(rows);
  }
  cleanup(days) {
    this.db.transaction(() => {
      this.prunePublished(days);
      this.db.prepare('DELETE FROM event_posts WHERE created_at<?').run(Date.now()-Math.max(7,days)*86400000);
      this.db.prepare("DELETE FROM preview_news WHERE seen_at < ?").run(Date.now()-days*86400000);
      this.db.prepare('DELETE FROM article_cache WHERE expires_at<=?').run(Date.now());
      this.db.prepare('DELETE FROM article_cache WHERE url IN (SELECT url FROM article_cache ORDER BY expires_at DESC LIMIT -1 OFFSET 2000)').run();
      this.db.prepare("DELETE FROM bot_events WHERE created_at<datetime('now','-90 days')").run();
      this.db.prepare("DELETE FROM api_usage WHERE created_at<datetime('now','-365 days')").run();
    })();
    this.db.pragma('optimize');
  }
  rememberPreview(item, rejected = false) {
    if (!item?.url) return;
    this.db.prepare("INSERT INTO preview_news(url,title,seen_at,rejected) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title, seen_at=excluded.seen_at, rejected=MAX(preview_news.rejected,excluded.rejected)").run(item.url,String(item.title||""),Date.now(),rejected?1:0);
  }

  filterChannelUnseen(items,days=30) {
    const cutoff=Date.now()-Math.max(1,Number(days)||30)*86400000;
    const rows=this.db.prepare("SELECT url FROM published_news WHERE published_at>=? AND url IS NOT NULL").all(new Date(cutoff).toISOString());
    rows.push(...this.db.prepare("SELECT url FROM preview_news WHERE seen_at>=?").all(cutoff));
    const seen=new Set(rows.map(row=>row.url).filter(Boolean));
    return items.filter(item=>item?.url&&!seen.has(item.url));
  }

  filterUnpublished(items,threshold,similarity,days,includePreviews=false) {
    const cutoff=Date.now()-days*86400000;
    const rows=this.db.prepare('SELECT title,url FROM published_news WHERE published_at>=?').all(new Date(cutoff).toISOString());
    // Rejected stories never enter automatic releases within the memory window.
    // Merely viewed stories are excluded from manual previews, not automatic releases.
    rows.push(...this.db.prepare("SELECT title,url FROM preview_news WHERE seen_at>=? AND (rejected=1 OR ?=1)").all(cutoff,includePreviews?1:0));
    const urls=new Set(rows.map(r=>r.url));
    if (!(threshold > 0)) return items.filter(x=>!urls.has(x.url)&&!rows.some(r=>similarity(x.title,r.title)>=threshold));
    const index = new Map();
    for (const row of rows) for (const word of tokenize(row.title)) {
      if (!index.has(word)) index.set(word, []);
      index.get(word).push(row);
    }
    return items.filter(item => {
      if (urls.has(item.url)) return false;
      const candidates = new Set();
      for (const word of tokenize(item.title)) for (const row of index.get(word)||[]) candidates.add(row);
      return ![...candidates].some(row=>similarity(item.title,row.title)>=threshold);
    });
  }
  getPublicationState(chatId) {
    return this.db.prepare('SELECT * FROM publication_state WHERE chat_id = ?').get(String(chatId));
  }

  setPublicationState(chatId, sentAt, nextAt, min, max) {
    this.db.prepare(`INSERT INTO publication_state(chat_id, sent_at, next_at, min, max)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(chat_id) DO UPDATE SET
      sent_at=excluded.sent_at, next_at=excluded.next_at, min=excluded.min, max=excluded.max`)
      .run(String(chatId), sentAt, nextAt, min, max);
  }

  prunePublished(days = 30) {
    this.db.prepare("DELETE FROM published_news WHERE datetime(published_at) < datetime('now', ?)").run(`-${days} days`);
  }

  hasPublished(item, threshold, similarityFn) {
    if (item.url) {
      const row = this.db.prepare('SELECT 1 FROM published_news WHERE url = ? LIMIT 1').get(item.url);
      if (row) return true;
    }
    const rows = this.db.prepare('SELECT title FROM published_news WHERE datetime(published_at) >= datetime(\'now\', \'-30 days\')').all();
    return rows.some(row => similarityFn(item.title, row.title) >= threshold);
  }

  addPublished(items) {
    const stmt = this.db.prepare('INSERT INTO published_news(title, url, published_at) VALUES (?, ?, ?)');
    const tx = this.db.transaction((rows) => {
      for (const x of rows) stmt.run(x.title, x.url || null, x.published_at || new Date().toISOString());
    });
    tx(items);
  }

  trackUsage(service, operation, usage = {}, usd = 0, rub = 0) {
    this.db.prepare(`INSERT INTO api_usage(service, operation, requests, prompt_tokens, completion_tokens, total_tokens, estimated_usd, estimated_rub)
      VALUES (?, ?, 1, ?, ?, ?, ?, ?)`)
      .run(service, operation, usage.prompt_tokens || 0, usage.completion_tokens || 0, usage.total_tokens || 0, usd || 0, rub || 0);
  }

  usageSummary() {
    return this.db.prepare(`SELECT service,
      SUM(requests) requests, SUM(prompt_tokens) prompt_tokens, SUM(completion_tokens) completion_tokens,
      SUM(total_tokens) total_tokens, SUM(estimated_usd) estimated_usd, SUM(estimated_rub) estimated_rub
      FROM api_usage GROUP BY service ORDER BY service`).all();
  }

  aiSpend(since) {
    return this.db.prepare("SELECT COALESCE(SUM(estimated_usd),0) AS total FROM api_usage WHERE service IN ('custom','openai','gemini','backup_ai') AND operation = 'generate' AND created_at >= ?").get(since).total;
  }

  requestsSince(service, since) {
    return this.db.prepare("SELECT COALESCE(SUM(requests),0) AS total FROM api_usage WHERE service = ? AND created_at >= ?").get(service,since).total;
  }

  recentUsage(days = 30) {
    return this.db.prepare(`SELECT service,
      SUM(requests) requests, SUM(prompt_tokens) prompt_tokens, SUM(completion_tokens) completion_tokens, SUM(total_tokens) total_tokens, SUM(estimated_usd) estimated_usd, SUM(estimated_rub) estimated_rub
      FROM api_usage WHERE created_at >= datetime('now', ?)
      GROUP BY service ORDER BY service`).all(`-${days} days`);
  }

  dailyAiUsage(days = 30) {
    const limit = Math.max(1, Math.min(365, Number(days) || 30));
    const rows = this.db.prepare(`SELECT date(created_at) day,
      SUM(prompt_tokens) prompt_tokens,
      SUM(completion_tokens) completion_tokens,
      SUM(total_tokens) total_tokens,
      SUM(estimated_rub) estimated_rub
      FROM api_usage
      WHERE service IN ('custom','openai','gemini','backup_ai')
        AND created_at >= datetime('now', ?)
      GROUP BY date(created_at)
      ORDER BY day`).all(`-${limit - 1} days`);
    const byDay = new Map(rows.map(row => [row.day, row]));
    const result = [];
    const today = new Date();
    for (let offset = limit - 1; offset >= 0; offset--) {
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
      const day = date.toISOString().slice(0, 10);
      result.push(byDay.get(day) || {day, prompt_tokens:0, completion_tokens:0, total_tokens:0, estimated_rub:0});
    }
    return result;
  }

  logEvent(eventType, chatId, userId, details = '') {
    this.db.prepare('INSERT INTO bot_events(event_type, chat_id, user_id, details) VALUES (?, ?, ?, ?)')
      .run(eventType, chatId != null ? String(chatId) : null, userId != null ? String(userId) : null, details);
  }

  close() { this.db.close(); }
}

module.exports = AppDatabase;
