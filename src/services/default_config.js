module.exports = () => ({
  "telegram": {
    "bot_token": "YOUR_BOT_TOKEN",
    "allowed_user_ids": [],
    "targets": [],
    "parse_mode": "HTML",
    "disable_web_page_preview": false,
    "footer_text": ""
  },
  "news_sources": {
    "rss_feeds": [
      "https://www.rbc.ru/rss/news.rss",
      "https://habr.com/ru/rss/all/all/?fl=ru",
      "https://tass.ru/rss/v2.xml",
      "https://ria.ru/export/rss2/index.xml",
      "https://www.kommersant.ru/rss/news.xml"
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
    "max_post_chars": 0,
    "items_count": 6,
    "russia_focused": 5,
    "international": 1,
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
    "editor_prompt": ""
  },
  "images": {
    "enabled": false,
    "provider": "unsplash",
    "access_key": "YOUR_UNSPLASH_ACCESS_KEY",
    "orientation": "landscape",
    "per_post": true,
    "original_images": false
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
    "quiet_enabled": false,
    "quiet_start": "23:00",
    "quiet_end": "08:00"
  },
  "monitoring": {
    "currency": {
      "usd_rub": 90
    },
    "free_limits": {
      "newsapi": {
        "requests": 100,
        "period": "day",
        "url": "https://newsapi.org/pricing",
        "note": "Developer: 100 requests/day; development/testing only",
        "api_key": "YOUR_NEWSAPI_KEY"
      },
      "gnews": {
        "requests": 100,
        "period": "day",
        "url": "https://gnews.io/pricing",
        "note": "Free: 100 requests/day; development/testing only",
        "api_key": "YOUR_GNEWS_KEY"
      },
      "mediastack": {
        "requests": 100,
        "period": "month",
        "url": "https://mediastack.com/pricing",
        "note": "Free: 100 calls/month",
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
    "duckdns": {
      "enabled": false,
      "domain": "",
      "token": "",
      "interval_minutes": 5
    },
    "telegram_2fa": false,
    "login_notifications": true
  },
  "ai": {
    "provider": "custom",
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
