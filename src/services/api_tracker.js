class ApiTracker {
  constructor(db, config) { this.db = db; this.cfg = config.monitoring || {}; }
  estimateRub(usd) { return Number(usd||0) * Number(this.cfg.currency?.usd_rub ?? 90); }
  trackHttp(service, operation) { this.db.trackUsage(service, operation, {}, 0, 0); }
  budgetStatus(now = new Date()) {
    const day = now.toISOString().slice(0,10) + " 00:00:00";
    const month = now.toISOString().slice(0,7) + "-01 00:00:00";
    return { day: this.db.aiSpend(day), month: this.db.aiSpend(month), dayLimit: Number(this.cfg.daily_ai_usd || 0), monthLimit: Number(this.cfg.monthly_ai_usd || 0) };
  }
  checkBudget(service, messages, maxOutput) {
    if (!this.cfg.daily_ai_usd && !this.cfg.monthly_ai_usd) return;
    const rates = this.cfg[service] || {};
    const separate = rates.input_usd_per_million != null && rates.output_usd_per_million != null;
    if (!separate && rates.usd_per_million_tokens == null) throw new Error("Лимит ИИ: укажи стоимость токенов для " + service);
    const input = Buffer.byteLength(JSON.stringify(messages), "utf8") + 256;
    const estimate = separate ? (input * Number(rates.input_usd_per_million) + maxOutput * Number(rates.output_usd_per_million)) / 1e6 : (input + maxOutput) * Number(rates.usd_per_million_tokens) / 1e6;
    const b = this.budgetStatus();
    if ((b.dayLimit && b.day + estimate > b.dayLimit) || (b.monthLimit && b.month + estimate > b.monthLimit)) throw new Error("Лимит расходов ИИ: запрос остановлен");
  }
  trackLlm(service, model, operation, usage = {}) {
    const prompt = Number(usage.prompt_tokens || 0), completion = Number(usage.completion_tokens || 0);
    const total = Number(usage.total_tokens || prompt + completion);
    const custom = this.cfg[service] || {};
    const input = custom.input_usd_per_million;
    const output = custom.output_usd_per_million;
    const usd = input != null && output != null
      ? (prompt * Number(input) + completion * Number(output)) / 1_000_000
      : total * Number(custom.usd_per_million_tokens || 0) / 1_000_000;
    this.db.trackUsage(service, operation, { ...usage, total_tokens: total }, usd, this.estimateRub(usd));
    return { totalTokens: total, usd, rub: this.estimateRub(usd) };
  }
  quotaUsage(service, period, now = new Date()) {
    const date = now.toISOString();
    if (period === "day") return this.db.requestsSince(service,date.slice(0,10)+" 00:00:00");
    if (period === "month") return this.db.requestsSince(service,date.slice(0,7)+"-01 00:00:00");
    return null;
  }
  summary() { return this.db.usageSummary(); }
  month() { return this.db.recentUsage(30); }
  daily(days = 30) { return this.db.dailyAiUsage(days); }
}
module.exports = ApiTracker;

