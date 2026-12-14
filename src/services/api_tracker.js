class ApiTracker {
  constructor(db, config) { this.db = db; this.cfg = config.monitoring || {}; }
  estimateRub(usd) { return Number(usd||0) * Number(this.cfg.currency?.usd_rub ?? 90); }
  trackHttp(service, operation) { this.db.trackUsage(service, operation, {}, 0, 0); }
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
  summary() { return this.db.usageSummary(); }
  month() { return this.db.recentUsage(30); }
}
module.exports = ApiTracker;

