function intervalMs(schedule, random = Math.random) {
  const min = Number(schedule.post_interval_min_minutes || 0);
  const max = Number(schedule.post_interval_max_minutes || 0);
  if (!min || max < min) return 0;
  return Math.round((min + random() * (max - min)) * 60000);
}

function quietNow(schedule, now) {
  if (!schedule.quiet_enabled) return false;
  const parts = new Intl.DateTimeFormat("en-GB",{timeZone:schedule.timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(now));
  const local = parts.find(p=>p.type==="hour").value+":"+parts.find(p=>p.type==="minute").value;
  const start=schedule.quiet_start, end=schedule.quiet_end;
  return start<end ? local>=start&&local<end : local>=start||local<end;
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
    const state = this.db.getPublicationState(chatId);
    const min = Number(this.schedule.post_interval_min_minutes);
    const max = Number(this.schedule.post_interval_max_minutes);
    const next = !state || !min ? 0 : state.min === min && state.max === max
      ? state.next_at
      : state.sent_at + intervalMs(this.schedule, this.random);
    while (this.now() < next || quietNow(this.schedule,this.now())) {
      if (this.stopped()) throw new Error("Публикации приостановлены");
      await this.sleep(1000);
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
module.exports = { intervalMs, quietNow, PublicationPacer };
