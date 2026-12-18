const fs = require("fs");
const { writeEnv, normalizeConfig } = require("./env_config");
const path = require("path");
const { resolveLlm } = require("./llm_config");
const { normalizeChannel } = require("./telegram_source");
const { subreddit, mastodonFeed } = require("./social_sources");
const { updateSettings } = require("./auto_updater");
const { validChatId } = require("../../scripts/configure_telegram");
const { sanitizeTelegramHtml } = require("./post_format");
const SECRET =
  /^(?:bot_token|api[_-]?key|access_key|password|token|secret|authorization)$/i;
const missing = (value) =>
  !value || /^(YOUR_|CHANGE_ME|PASTE_)/.test(String(value));
function merge(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (base && typeof base === "object") {
    const result = {};
    for (const key of new Set([
      ...Object.keys(base),
      ...Object.keys(extra || {}),
    ])) {
      if (["__proto__", "prototype", "constructor"].includes(key))
        throw new Error("Недопустимое имя параметра");
      result[key] = key in base ? merge(base[key], extra?.[key]) : extra[key];
    }
    return result;
  }
  return extra === undefined ? base : extra;
}
function maskSecrets(value, keys = [], prefix = "") {
  if (Array.isArray(value))
    return value.map((item, i) => maskSecrets(item, keys, `${prefix}.${i}`));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      const name = prefix ? `${prefix}.${key}` : key;
      if (SECRET.test(key)) {
        if (!missing(item)) keys.push(name);
        return [key, ""];
      }
      return [key, maskSecrets(item, keys, name)];
    }),
  );
}
function preserveSecrets(previous, incoming) {
  if (Array.isArray(incoming))
    return incoming.map((v, i) =>
      preserveSecrets(
        v && typeof v === "object" && v.key_id ? (previous || []).find(old=>old.key_id===v.key_id) : v && typeof v === "object" && v.url
          ? (previous || []).find(
              (old) => old.url === v.url && old.name === v.name,
            )
          : previous?.[i],
        v,
      ),
    );
  if (!incoming || typeof incoming !== "object") return incoming;
  const result = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (["__proto__", "prototype", "constructor"].includes(key))
      throw new Error("Недопустимое имя параметра");
    result[key] =
      SECRET.test(key) && value === ""
        ? previous?.[key] || ""
        : SECRET.test(key) && value === "-"
          ? ""
          : preserveSecrets(previous?.[key], value);
  }
  return result;
}
function validate(config, ready = false) {
  const errors = [];
  function checkKeys(obj){if(!obj||typeof obj!=="object")return; if(Object.hasOwn(obj,"extra_keys")&&(!Array.isArray(obj.extra_keys)||obj.extra_keys.length>10||obj.extra_keys.some(x=>!x||typeof x.api_key!=="string"||!x.api_key.trim()||x.api_key.length>4096||/[\\r\\n]/.test(x.api_key))))errors.push("Дополнительные API-ключи: до 10 непустых ключей"); for(const v of Object.values(obj))checkKeys(v);}
  checkKeys(config);
  const fail = (ok, text) => {
    if (!ok) errors.push(text);
  };
  const number = (value, min, max, label) =>
    fail(
      typeof value === "number" &&
        Number.isFinite(value) &&
        value >= min &&
        value <= max,
      `${label}: допустимо от ${min} до ${max}`,
    );
  const http = (value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  };
  try {
    updateSettings(config);
  } catch (e) {
    errors.push(e.message);
  }
  fail(
    ["html", "rich_html"].includes(config.ai?.format),
    "Выбери HTML или Rich HTML",
  );
  for (const section of [
    "telegram",
    "ai",
    "digest",
    "schedule",
    "news_sources",
    "images",
    "network",
    "web",
    "monitoring",
    "updates",
  ])
    fail(
      config[section] &&
        typeof config[section] === "object" &&
        !Array.isArray(config[section]),
      `Не заполнен раздел ${section}`,
    );
  if (errors.length) return errors;
  for (const service of ["vk","mastodon"]) {
    const p=config.publication?.[service];
    if (!p) continue;
    fail(typeof p.enabled==="boolean",service+": включение");
    number(p.max_chars,100,service==="vk"?4096:10000,service+": лимит символов");
    fail(Number.isInteger(p.max_chars),service+": лимит должен быть целым числом");
    if(service==="mastodon") { fail(typeof p.auto_hashtags==="boolean","Mastodon: автохэштеги"); fail(Number.isInteger(p.hashtag_count)&&p.hashtag_count>=1&&p.hashtag_count<=5,"Mastodon: от 1 до 5 хэштегов"); }
    if (!p.enabled) continue;
    fail(!missing(p.token),service+": укажи токен");
    if(service==="vk") fail(/^\d+$/.test(String(p.group_id)), "VK: положительный ID сообщества");
    else { try { require("./social_publisher").mastodonOrigin(p.server); } catch(e){errors.push(e.message);} fail(["public","unlisted","private"].includes(p.visibility),"Mastodon: видимость"); }
  }

  fail(
    typeof config.telegram.posting_enabled === "boolean",
    "Публикации в Telegram: выбери да или нет",
  );
  fail(
    Array.isArray(config.telegram.targets),
    "Получатели должны быть списком",
  );
  for (const [i, t] of (Array.isArray(config.telegram.targets)
    ? config.telegram.targets
    : []
  ).entries()) {
    fail(
      t && ["channel", "supergroup", "group", "private"].includes(t.type),
      `Получатель ${i + 1}: выбери тип`,
    );
    fail(
      t && validChatId(String(t.chat_id || ""), t.type),
      `Получатель ${i + 1}: некорректный ID или @имя`,
    );
    if(t){fail(t.footer_mode===undefined||["inherit","custom","none"].includes(t.footer_mode),`Получатель ${i+1}: неверный режим подписи`);if(t.footer_text!==undefined){try{if(typeof t.footer_text!=="string"||t.footer_text.length>800)throw Error("до 800 символов HTML");sanitizeTelegramHtml(t.footer_text,800);}catch(error){errors.push(`Получатель ${i+1}: подпись — ${error.message}`);}}}
  }
  fail(
    Array.isArray(config.telegram.allowed_user_ids) &&
      config.telegram.allowed_user_ids.every(
        (id) =>
          /^\d+$/.test(String(id)) &&
          Number.isSafeInteger(Number(id)) &&
          Number(id) > 0,
      ),
    "Администраторы: введи положительные числовые Telegram ID",
  );
  try {
    sanitizeTelegramHtml(config.telegram.footer_text, 800);
  } catch (error) {
    errors.push(`Подпись: ${error.message}`);
  }
  fail(Number.isInteger(config.telegram.max_post_chars) && config.telegram.max_post_chars >= 100 && config.telegram.max_post_chars <= 4096, "Telegram: лимит от 100 до 4096 символов");
  fail(Array.isArray(config.digest.countries) && config.digest.countries.length<=195 && config.digest.countries.every(x=>typeof x==="string" && x.trim().length>0 && x.length<=80),"Страны новостей: укажи список стран или оставь пустым для всего мира");
  fail(["global","ru","eu","us","custom"].includes(config.digest.audience_region),"Некорректный регион аудитории");
  fail(["adult","family"].includes(config.digest.audience_age),"Некорректный возраст аудитории");
  fail(typeof config.digest.quality_review==="boolean","Редакционная проверка: выбери да или нет");
  for(const key of ["moderation_topics","primary_sources"]) fail(Array.isArray(config.digest[key])&&config.digest[key].length<=100&&config.digest[key].every(x=>typeof x==="string"&&x.length<=200),"Некорректный список редакционных ограничений");
  number(config.digest.min_sources,2,6,"Минимум источников");
  number(config.digest.merge_similarity,0.5,1,"Сходство новостей");
  fail(typeof config.digest.editor_prompt==="string"&&config.digest.editor_prompt.length<=8000,"Промпт: до 8000 символов");
  for(const key of ["source_priority","source_blacklist"])fail(Array.isArray(config.digest[key])&&config.digest[key].length<=100&&config.digest[key].every(x=>typeof x==="string"&&x.length<=200),"Список источников некорректен");
  number(config.digest.items_count, 1, 30, "Количество новостей");
  for (const key of ["russia_focused", "international"])
    number(config.digest[key], 0, 30, "Количество новостей в категории");
  fail(
    config.digest.russia_focused + config.digest.international ===
      config.digest.items_count,
    "Сумма российских и международных новостей должна совпадать с общим количеством",
  );
  number(config.digest.lookback_hours, 1, 720, "Возраст новостей, часов");
  number(config.digest.max_candidates_for_llm, 1, 100, "Кандидаты для ИИ");
  number(config.digest.max_llm_calls_per_run, 1, 30, "Лимит вызовов ИИ");
  number(
    config.digest.max_input_chars_per_item,
    100,
    20000,
    "Длина исходного материала",
  );
  number(config.digest.dedup_similarity, 0, 1, "Порог похожести");
  number(config.digest.memory_days, 1, 3650, "Хранение истории");
  fail(
    ["single", "digest"].includes(config.digest.mode),
    "Выбери режим публикации",
  );
  fail(
    typeof config.digest.show_source === "boolean",
    "Показывать источник: выбери да или нет",
  );
  const schedule = config.schedule;
  fail(typeof schedule.quiet_enabled === "boolean", "Тихие часы: выбери да или нет");
  for (const key of ["quiet_start","quiet_end"]) fail(/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule[key]), "Тихие часы: формат ЧЧ:ММ");
  if (schedule.quiet_enabled) fail(schedule.quiet_start !== schedule.quiet_end, "Начало и конец тихих часов должны отличаться");
  fail(typeof config.digest.translate_to_russian === "boolean", "Перевод: выбери да или нет");
  const fulltext = config.news_sources.fulltext;
  fail(typeof fulltext.enabled === "boolean", "Полный текст: выбери да или нет");
  number(fulltext.max_articles,1,100,"Количество полных статей");
  number(fulltext.max_chars,1000,20000,"Длина статьи");
  number(fulltext.timeout_ms,1000,30000,"Таймаут статьи");
  for (const key of ["daily_ai_usd","monthly_ai_usd"]) number(config.monitoring[key],0,1000000,"Лимит расходов ИИ, USD");
  for (const key of ["post_interval_min_minutes", "post_interval_max_minutes"]) {
    number(schedule[key], 0, 1440, "Пауза между постами (минуты)");
    fail(Number.isInteger(schedule[key]), "Пауза между постами: целое число минут");
  }
  fail(schedule.post_interval_max_minutes >= schedule.post_interval_min_minutes && (schedule.post_interval_min_minutes !== 0 || schedule.post_interval_max_minutes === 0), "Пауза между постами: 0/0 или диапазон от 1 до 1440 минут");
  number(schedule.interval_min_minutes, 0, 1440, "Минимальный интервал");
  number(schedule.interval_max_minutes, 0, 1440, "Максимальный интервал");
  if (schedule.interval_min_minutes > 0)
    fail(
      schedule.interval_max_minutes >= schedule.interval_min_minutes,
      "Максимальный интервал должен быть не меньше минимального",
    );
  else {
    try {
      fail(
        require("node-cron").validate(schedule.cron || ""),
        "Некорректное cron-расписание",
      );
    } catch {
      errors.push("Не удалось проверить cron-расписание");
    }
  }
  fail(
    typeof schedule.timezone === "string" && schedule.timezone.length > 0,
    "Укажи часовой пояс",
  );
  try {
    new Intl.DateTimeFormat("ru", { timeZone: schedule.timezone });
  } catch {
    errors.push("Некорректный часовой пояс");
  }
  fail(
    Array.isArray(config.news_sources.rss_feeds) &&
      config.news_sources.rss_feeds.every(http),
    "RSS: укажи HTTP(S)-адреса лент",
  );
  const ma=config.news_sources.mastodon_api;
  if(ma) {
    fail(typeof ma.enabled==="boolean" && typeof ma.fallback_only==="boolean","Mastodon API: настройки включения");
    fail(Number.isInteger(ma.limit)&&ma.limit>=1&&ma.limit<=40,"Mastodon API: лимит 1–40");
    if(ma.enabled) {
      try { require("./mastodon_api").endpoint(ma); } catch(e){errors.push(e.message);}
      if(["home","list"].includes(ma.timeline)) fail(!missing(ma.token),"Mastodon API: нужен пользовательский токен");
    }
  }
  const tgSources = config.news_sources.telegram;
  if (tgSources) {
    fail(typeof tgSources.enabled === "boolean", "Telegram-источники: выбери да или нет");
    fail(Array.isArray(tgSources.channels) && tgSources.channels.length <= 30, "Telegram: укажи не более 30 каналов");
    if (Array.isArray(tgSources.channels)) {
      for (const channel of tgSources.channels.filter(x=>String(x||"").trim())) {
        try { normalizeChannel(channel); }
        catch { errors.push("Telegram: неверный адрес публичного канала"); }
      }
      if (tgSources.enabled) fail(tgSources.channels.some(x=>String(x||"").trim()), "Telegram: добавь хотя бы один канал");
    }
    number(tgSources.max_posts, 1, 20, "Telegram: публикаций на канал");
    number(tgSources.timeout_ms, 1000, 30000, "Telegram: таймаут");
  }
  for (const [service, field, check] of [
    ["reddit", "subreddits", subreddit],
    ["mastodon", "feeds", mastodonFeed],
    ["google_news", "queries", value => { if (typeof value !== "string" || !value.trim() || value.length > 300) throw new Error("query"); }]
  ]) {
    const settings = config.news_sources[service];
    if (!settings) continue;
    fail(typeof settings.enabled === "boolean", service + ": выбери да или нет");
    const values = settings[field];
    fail(Array.isArray(values) && values.length <= 20, service + ": не более 20 источников");
    if (Array.isArray(values)) {
      if (settings.enabled) fail(values.length > 0, service + ": добавь источник");
      for (const value of values) {
        try { check(value); } catch { errors.push(service + ": неверный источник"); }
      }
    }
    fail(Number.isInteger(settings.limit), service + ": лимит должен быть целым");
    number(settings.limit, 1, 50, service + ": публикаций на источник");
    if (service === "google_news") {
      fail(/^[a-z]{2}$/i.test(settings.language || ""), "Google News: язык из двух букв");
      fail(/^[A-Z]{2}$/.test(settings.country || ""), "Google News: страна из двух заглавных букв");
    }
  }
  const newsApiCategories = new Set([
    "business",
    "entertainment",
    "general",
    "health",
    "science",
    "sports",
    "technology",
  ]);
  fail(
    Array.isArray(config.news_sources.newsapi.categories) &&
      config.news_sources.newsapi.categories.every((value) =>
        newsApiCategories.has(value),
      ),
    "NewsAPI: выбери поддерживаемые категории",
  );
  fail(
    ["unsplash", "wikimedia"].includes(config.images.provider),
    "Фото: выбери поддерживаемый сервис",
  );
  fail(
    ["all", "telegram_only"].includes(config.news_sources.source_mode),
    "Источники: выбери общий режим или только Telegram",
  );
  if (config.news_sources.source_mode === "telegram_only") {
    fail(config.news_sources.telegram?.enabled === true, "Режим «Только Telegram»: включи Telegram-источник");
    fail((config.news_sources.telegram?.channels || []).length > 0, "Режим «Только Telegram»: добавь хотя бы один канал");
  }
  fail(typeof config.digest.interest_enabled === "boolean", "Интересность: выбери да или нет");
  number(config.digest.min_interest, 0, 100, "Минимальная интересность");
  number(config.digest.interest_weight, 0, 1, "Вес интересности");
  fail(
    ["landscape", "portrait", "squarish"].includes(config.images.orientation),
    "Фото: выбери ориентацию",
  );
  fail(
    typeof config.images.enabled === "boolean" &&
      typeof config.images.per_post === "boolean",
    "Фото: переключатели должны быть да или нет",
  );
  const proxySettings = config.network.public_proxy_fallback;
  fail(
    proxySettings && typeof proxySettings === "object",
    "Не заполнены настройки резервных прокси",
  );
  if (proxySettings) {
    fail(
      typeof proxySettings.enabled === "boolean",
      "Резервные прокси: выбери да или нет",
    );
    fail(
      /^data\/proxies\/[a-z0-9._-]+$/i.test(proxySettings.file || ""),
      "Резервные прокси: файл должен находиться в data/proxies",
    );
    number(proxySettings.timeout_ms, 1000, 60000, "Резервные прокси: таймаут");
  }
  for (const key of ["custom", "openai", "gemini", "backup_ai"]) {
    const cfg = config[key];
    if (!cfg) continue;
    if (cfg.models !== undefined) fail(Array.isArray(cfg.models) && cfg.models.length <= 100 && cfg.models.every(m=>typeof m==="string" && m.trim()===m && m.length>0 && m.length<=256 && !/[\r\n]/.test(m)), key+": некорректный список моделей (до 100)");
    if (key === "backup_ai") {
      fail(typeof cfg.enabled === "boolean", "Резервная модель: выбери да или нет");
      if (!cfg.enabled) continue;
      fail(!missing(cfg.api_key), "Резервная модель: укажи API-ключ");
      fail(!missing(cfg.model), "Резервная модель: укажи название модели");
      try { resolveLlm(config, key); } catch (error) { errors.push("Резервная модель: " + error.message); }
    }
    number(cfg.timeout_ms, 1000, 300000, `${key}: таймаут`);
    number(cfg.max_output_tokens, 128, 32768, `${key}: лимит токенов`);
    if (cfg.base_url && !http(cfg.base_url))
      errors.push(`${key}: неверный Base URL`);
  }
  const hn=config.news_sources.hacker_news;
  const cu=config.news_sources.currents;
  if(hn) {
    fail(typeof hn.enabled==="boolean","Hacker News: включение");
    fail(["topstories","newstories","beststories"].includes(hn.feed),"Hacker News: выбери ленту");
    fail(Number.isInteger(hn.limit)&&hn.limit>=1&&hn.limit<=50,"Hacker News: от 1 до 50 материалов");
    fail(Number.isInteger(hn.min_score)&&hn.min_score>=0&&hn.min_score<=10000,"Hacker News: минимальный рейтинг от 0 до 10000");
  }
  if(cu) {
    fail(typeof cu.enabled==="boolean","Currents API: включение");
    fail(Number.isInteger(cu.page_size)&&cu.page_size>=1&&cu.page_size<=50,"Currents API: от 1 до 50 материалов");
    fail(/^[a-z]{2}$/i.test(cu.language||""),"Currents API: язык из двух букв");
    if(cu.enabled) fail(!missing(cu.api_key),"Currents API: введи ключ");
  }
  const selected = config.ai.provider;
  fail(
    ["custom","openai","gemini"].includes(selected),
    "Выбери ИИ-провайдера",
  );
  if (selected === "custom" && config.custom?.base_url) {
    try {
      resolveLlm(config);
    } catch (e) {
      errors.push(e.message);
    }
  }
  number(
    config.updates.intervalSeconds,
    60,
    86400,
    "Период проверки обновлений, секунды",
  );
  for (const provider of ["custom", "openai", "gemini", "backup_ai"])
    for (const key of [
      "input_usd_per_million",
      "output_usd_per_million",
      "usd_per_million_tokens",
    ]) {
      const value = config.monitoring[provider]?.[key];
      if (value !== null && value !== undefined)
        number(value, 0, 1000000, "Цена API");
    }
  if(config.web.telegram_2fa===true){
    fail(config.setup?.completed===true,"2FA: сначала заверши настройку бота");
    fail(config.telegram.allowed_user_ids.length>0,"2FA: добавь администратора");
    fail(/^\\d{5,}:[a-zA-Z0-9_-]{20,}$/.test(config.telegram.bot_token||""),"2FA: укажи токен бота");
  }
  if (config.web.enabled) {
    number(config.web.port, 1, 65535, "Порт панели");
    fail(!missing(config.web.password), "Задай пароль панели");
  }
  if (config.images.enabled && config.images.provider === "unsplash" && config.images.open_sources === false)
    fail(
      !missing(config.images.access_key),
      "Фото: введи Unsplash Access Key, разреши открытые источники или выбери Wikimedia",
    );
  fail(
    Array.isArray(config.news_sources.custom),
    "Пользовательские источники должны быть списком",
  );
  for (const source of Array.isArray(config.news_sources.custom)
    ? config.news_sources.custom
    : [])
    if (source.enabled)
      fail(
        http(source.url),
        "У пользовательского источника должен быть HTTP(S)-адрес",
      );
  if (ready) {
    const sources = config.news_sources;
    const hasSources = (sources.rss_feeds || []).length > 0 ||
      (sources.custom || []).some(x => x.enabled !== false) ||
      ["newsapi","gnews","mediastack","telegram","reddit","mastodon","mastodon_api","google_news","hacker_news","currents"].some(key => sources[key]?.enabled === true);
    fail(hasSources || (["openai","gemini"].includes(selected) && config.ai.web_search !== false), "Добавь хотя бы один источник новостей");
    for (const key of ["newsapi", "gnews", "mediastack"])
      if (config.news_sources[key]?.enabled)
        fail(
          !missing(config.news_sources[key].api_key) ||
            !missing(config.monitoring.free_limits?.[key]?.api_key),
          `Введи API-ключ источника ${key} или выключи его`,
        );

    fail(
      /^\d{5,}:[a-zA-Z0-9_-]{20,}$/.test(config.telegram.bot_token || ""),
      "Введи токен Telegram-бота из @BotFather",
    );
    fail(
      config.telegram.allowed_user_ids.length > 0,
      "Добавь хотя бы одного администратора",
    );
    fail(
      config.telegram.targets.some((t) => t.enabled !== false),
      "Добавь хотя бы одного включённого получателя",
    );
    const llm = config[selected] || {};
    fail(llm.enabled !== false, "Выбранный ИИ-провайдер отключён");
    fail(!missing(llm.api_key), "Введи API-ключ выбранного ИИ-провайдера");
    fail(!missing(llm.model), "Укажи модель выбранного ИИ-провайдера");
    if (["custom","openai","gemini"].includes(selected)) {
      try {
        resolveLlm(config);
      } catch (e) {
        errors.push(e.message);
      }
    }
  }
  return [...new Set(errors)];
}
function prepareConfig(example, current = {}) {
  const config = normalizeConfig(merge(merge({...{publication:{vk:{enabled:false,group_id:"",token:"",max_chars:4096},mastodon:{enabled:false,server:"https://mastodon.social",token:"",visibility:"public",max_chars:500,auto_hashtags:true,hashtag_count:3}}},news_sources:{mastodon_api:{enabled:false,server:"https://mastodon.social",token:"",timeline:"home",list_id:"",hashtag:"news",limit:20,fallback_only:true}}},example), current));
  if (current.telegram?.max_post_chars == null && current.digest?.max_post_chars > 0)
    config.telegram.max_post_chars = current.digest.max_post_chars;
  delete config.digest.max_post_chars;
  config.telegram.targets = (config.telegram.targets || []).filter(
    (t) => !missing(t.chat_id),
  );
  config.telegram.allowed_user_ids = (
    config.telegram.allowed_user_ids || []
  ).filter((id) => !missing(id));
  // Migrate only retired built-in RSS URLs; keep user-added feeds intact.
  if (Array.isArray(config.news_sources?.rss_feeds)) {
    const replacements = {
      "https://www.rbc.ru/rss/news.rss": "https://rssexport.rbc.ru/rbcnews/news/30/full.rss",
      "https://www.kommersant.ru/rss/news.xml": "https://www.kommersant.ru/rss/main.xml"
    };
    config.news_sources.rss_feeds = [...new Set(config.news_sources.rss_feeds.map(url => Object.hasOwn(replacements,url) ? replacements[url] : url))];
  }
  const translatedNotes = {"Developer: 100 requests/day; development/testing only":"Тариф Developer: 100 запросов в сутки, только для разработки и тестирования.","Free: 100 requests/day; development/testing only":"Бесплатный тариф: 100 запросов в сутки, только для разработки и тестирования.","Free: 100 calls/month":"Бесплатный тариф: 100 запросов в месяц."};
  for (const quota of Object.values(config.monitoring?.free_limits || {})) if (Object.hasOwn(translatedNotes,quota.note)) quota.note=translatedNotes[quota.note];
  if (missing(config.telegram.footer_text)) config.telegram.footer_text = "";
  for (const key of ["newsapi", "gnews", "mediastack"])
    if (missing(config.news_sources[key]?.api_key))
      config.news_sources[key].enabled = false;
  if (!current.setup)
    config.setup = { completed: validate(config, true).length === 0 };
  return config;
}
function saveConfig(file, config) {
  if (fs.existsSync(file)) {
    fs.copyFileSync(file, file + ".previous.bak");
    fs.chmodSync(file + ".previous.bak", 0o600);
  }
  writeEnv(file, normalizeConfig(config));
}
module.exports = {
  merge,
  maskSecrets,
  preserveSecrets,
  validate,
  prepareConfig,
  saveConfig,
  missing,
};
