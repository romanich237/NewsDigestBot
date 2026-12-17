module.exports = Object.freeze({
  maxMessage: 3000,
  maxChanges: 20,
  allowed: Object.freeze([
    "schedule.interval_min_minutes","schedule.interval_max_minutes","schedule.post_interval_min_minutes","schedule.post_interval_max_minutes","schedule.quiet_enabled","schedule.quiet_start","schedule.quiet_end",
    "digest.emoji_enabled","digest.emoji_max","digest.emoji_premium","digest.countries","digest.editor_prompt","digest.keywords","digest.exclude_keywords","digest.show_source","digest.merge_news","digest.verify_sources","digest.quality_review","digest.audience_region","digest.audience_age","digest.moderation_topics","digest.primary_sources","digest.source_priority","digest.source_blacklist",
    "news_sources.rss_feeds","news_sources.telegram.channels","news_sources.telegram.enabled"
  ])
});
