function intervalMs(schedule, random = Math.random) {
  const min = Number(schedule.post_interval_min_minutes || 0);
  const max = Number(schedule.post_interval_max_minutes || 0);
  if (!min || max < min) return 0;
  return Math.round((min + random() * (max - min)) * 60000);
}

class PublicationPacer {
  constructor(db, schedule, options = {}) {
    this.db = db;
    this.schedule = schedule;
    this.now = options.now || Date.now;
    this.random = options.random || Math.random;
    this.sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
    this.stopped = options.stopped || (() => false);
  }
  async before(chatId) {
    if (!this.schedule.post_interval_min_minutes) return;
    const state = this.db.getPublicationState(chatId);
    if (!state) return;
    const min = Number(this.schedule.post_interval_min_minutes);
    const max = Number(this.schedule.post_interval_max_minutes);
    const next = state.min === min && state.max === max
      ? state.next_at
      : state.sent_at + intervalMs(this.schedule, this.random);
    while (this.now() < next) {
      if (this.stopped()) throw new Error("Публикации приостановлены");
      await this.sleep(Math.min(1000, Math.max(0, next - this.now())));
    }
    if (this.stopped()) throw new Error("Публикации приостановлены");
  }
  after(chatId) {
    const now = this.now();
    this.db.setPublicationState(chatId, now, now + intervalMs(this.schedule, this.random),
      Number(this.schedule.post_interval_min_minutes || 0),
      Number(this.schedule.post_interval_max_minutes || 0));
  }
}
module.exports = { intervalMs, PublicationPacer };
