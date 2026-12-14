const test = require("node:test");
const assert = require("node:assert/strict");
const { intervalMs, PublicationPacer } = require("../src/services/publication_pacer");

test("фиксированный и случайный интервал", () => {
  assert.equal(intervalMs({post_interval_min_minutes: 5, post_interval_max_minutes: 5}), 300000);
  assert.equal(intervalMs({post_interval_min_minutes: 1, post_interval_max_minutes: 5}, () => 0.5), 180000);
  assert.equal(intervalMs({}), 0);
});

test("пауза сохраняется между выпусками и разделяется по чатам", async () => {
  let now = 100000;
  const rows = new Map();
  const db = {
    getPublicationState: id => rows.get(id),
    setPublicationState: (id, sent_at, next_at, min, max) => rows.set(id, {sent_at, next_at, min, max})
  };
  const schedule = {post_interval_min_minutes: 1, post_interval_max_minutes: 5};
  const options = {now: () => now, random: () => 0.5, sleep: async ms => { now += ms; }};
  const pacer = new PublicationPacer(db, schedule, options);
  await pacer.before("a");
  pacer.after("a");
  await pacer.before("b");
  assert.equal(now, 100000);
  await new PublicationPacer(db, schedule, options).before("a");
  assert.equal(now, 280000);
});
