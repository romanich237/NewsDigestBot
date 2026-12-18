module.exports = () => ({
  "telegram": {
    "bot_token": "YOUR_BOT_TOKEN",
    "allowed_user_ids": [],
    "targets": [],
    "parse_mode": "HTML",
    "disable_web_page_preview": false,
    "posting_enabled": true,
    "footer_text": "",
    "interactive_enabled": false,
    "post_buttons_enabled": true,
    "max_post_chars": 4096
  },
  "news_sources": {
    "source_mode": "all",
    "rsshub":{"enabled":false,"base_url":"https://rsshub.app","routes":[]},
    "vk":{"enabled":false,"api_key":"","groups":[]},
    "hacker_news": {"enabled":false,"feed":"topstories","limit":20,"min_score":10},
    "currents": {"enabled":false,"api_key":"","language":"ru","page_size":20},
    "rss_feeds": [
      "https://rssexport.rbc.ru/rbcnews/news/30/full.rss",
      "https://habr.com/ru/rss/all/all/?fl=ru",
      "https://tass.ru/rss/v2.xml",
      "https://ria.ru/export/rss2/index.xml",
      "https://www.kommersant.ru/rss/main.xml"
    ],
    "newsapi": {
      "enabled": false,
      "api_key": "YOUR_NEWSAPI_KEY",
      "categories": [
        "technology",
        "science"
      ],
      "language": "ru",
      "page_size": 30,
      "country": "ru"
    },
    "gnews": {
      "enabled": false,
      "api_key": "YOUR_GNEWS_KEY",
      "categories": [
        "technology",
        "science"
      ],
      "language": "ru",
      "page_size": 10,
      "country": "ru"
    },
    "mediastack": {
      "enabled": false,
      "api_key": "YOUR_MEDIASTACK_KEY",
      "categories": [
        "technology",
        "science"
      ],
      "language": "ru",
      "page_size": 30
    },
    "custom": [],
    "telegram": {
      "enabled": false,
      "channels": [],
      "max_posts": 20,
      "timeout_ms": 15000
    },
    "reddit": {
      "enabled": false,
      "subreddits": [],
      "limit": 20
    },
    "mastodon": {
      "enabled": false,
      "feeds": [],
      "limit": 20
    },
    "google_news": {
      "enabled": false,
      "queries": [],
      "language": "ru",
      "country": "RU",
      "limit": 20
    },
    "fulltext": {
      "enabled": false,
      "max_articles": 20,
      "max_chars": 12000,
      "timeout_ms": 10000
    }
  },
  "digest": {
    "items_count": 6,
    "russia_focused": 5,
    "international": 1,
    "exclude_only": false,
    "countries": ["Россия"],
    "keywords": [
      "Россия",
      "РФ",
      "Роскомнадзор",
      "РКН",
      "VPN",
      "Telegram",
      "телеграм",
      "технологии",
      "IT",
      "интернет",
      "кибербезопасность"
    ],
    "exclude_keywords": [
      "спорт",
      "шоу-бизнес",
      "знаменитости"
    ],
    "lookback_hours": 48,
    "max_candidates_for_llm": 20,
    "dedup_similarity": 0.86,
    "memory_days": 30,
    "max_llm_calls_per_run": 8,
    "max_input_chars_per_item": 2200,
    "inline_url": true,
    "show_source": true,
    "mode": "single",
    "translate_to_russian": false,
    "verify_sources": false,
    "min_sources": 2,
    "merge_news": false,
    "merge_similarity": 0.75,
    "source_priority": [],
    "source_blacklist": [],
    "editor_prompt": "",
    "emoji_enabled": false,
    "emoji_max": 3,
    "emoji_premium": false,
    "emoji_catalog": [],
    "quality_review": true,
    "importance_enabled": true,
    "interest_enabled": true,
    "min_interest": 35,
    "interest_weight": 0.45,
    "semantic_duplicates": true,
    "event_updates": true,
    "audience_region": "global",
    "audience_age": "adult",
    "moderation_topics": [],
    "primary_sources": []
  },
  "images": {
    "enabled": false,
    "provider": "unsplash",
    "access_key": "YOUR_UNSPLASH_ACCESS_KEY",
    "orientation": "landscape",
    "per_post": true,
    "original_images": true,
    "open_sources": true
  },
  "network": {
    "public_proxy_fallback": {
      "enabled": true,
      "file": "data/proxies/socks5.txt",
      "timeout_ms": 12000
    }
  },
  "schedule": {
    "cron": "0 * * * *",
    "timezone": "Europe/Moscow",
    "interval_min_minutes": 30,
    "interval_max_minutes": 60,
    "post_interval_min_minutes": 0,
    "post_interval_max_minutes": 0,
    "urgent_enabled": false,
    "urgent_keywords": [],
    "urgent_ignore_quiet": false,
    "quiet_enabled": false,
    "quiet_start": "23:00",
    "quiet_end": "08:00"
  },
  "monitoring": {
    "currency": {
      "usd_rub": 90
    },
    "free_limits": {
      "currents":{"requests":250,"period":"day","url":"https://currentsapi.services/en/docs/","note":"250 запросов в сутки. Локальный учёт по UTC."},
      "newsapi": {
        "requests": 100,
        "period": "day",
        "url": "https://newsapi.org/pricing",
        "note": "Тариф Developer: 100 запросов в сутки, только для разработки и тестирования.",
        "api_key": "YOUR_NEWSAPI_KEY"
      },
      "gnews": {
        "requests": 100,
        "period": "day",
        "url": "https://gnews.io/pricing",
        "note": "Бесплатный тариф: 100 запросов в сутки, только для разработки и тестирования.",
        "api_key": "YOUR_GNEWS_KEY"
      },
      "mediastack": {
        "requests": 100,
        "period": "month",
        "url": "https://mediastack.com/pricing",
        "note": "Бесплатный тариф: 100 запросов в месяц.",
        "api_key": "YOUR_MEDIASTACK_KEY"
      }
    },
    "custom": {
      "input_usd_per_million": null,
      "output_usd_per_million": null,
      "usd_per_million_tokens": null
    },
    "backup_ai": {
      "input_usd_per_million": null,
      "output_usd_per_million": null,
      "usd_per_million_tokens": null
    },
    "openai": {"input_usd_per_million":null,"output_usd_per_million":null,"usd_per_million_tokens":null},
    "gemini": {"input_usd_per_million":null,"output_usd_per_million":null,"usd_per_million_tokens":null},
    "daily_ai_usd": 0,
    "monthly_ai_usd": 0
  },
  "web": {
    "enabled": false,
    "port": 3000,
    "host": "0.0.0.0",
    "domain": "",
    "password": "CHANGE_ME_ADMIN_PASSWORD",
    "auto_ssl": true,
    "ssl_email": "",
    "random_port": true,
    "telegram_2fa": false,
    "login_notifications": true
  },
  "ai": {
    "provider": "custom",
    "web_search": true,
    "format": "rich_html"
  },
  "updates": {
    "enabled": true,
    "autoInstall": true,
    "intervalSeconds": 60,
    "repository": "romanich237/NewsDigestBot",
    "branch": "main"
  },
  "custom": {
    "enabled": true,
    "base_url": "https://api.example.com/v1",
    "api_key": "YOUR_CUSTOM_API_KEY",
    "model": "YOUR_CUSTOM_MODEL",
    "timeout_ms": 90000,
    "max_output_tokens": 8192,
    "token_parameter": "max_tokens",
    "temperature": null
  },
  "openai": {"enabled":true,"api_key":"","model":"gpt-5-mini","timeout_ms":90000,"max_output_tokens":8192},
  "gemini": {"enabled":true,"api_key":"","model":"gemini-2.5-flash","timeout_ms":90000,"max_output_tokens":8192},
  "backup_ai": {
    "enabled": false,
    "base_url": "",
    "api_key": "",
    "model": "",
    "timeout_ms": 60000,
    "max_output_tokens": 8192,
    "token_parameter": "max_tokens",
    "temperature": null
  },
  "setup": {
    "completed": false
  }
});
