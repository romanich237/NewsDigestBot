"use strict";
const assistantHistory=[];
const $ = (id) => document.getElementById(id);
let config = {},
  secrets = new Set(),
  csrf = "",
  revision = "",
  current = "overview",
  setupRequired = false,
  sequence = 0,
  dirty = false,
  autoSaveTimer,
  testTimer,
  editGeneration = 0,
  saveInFlight = false,
  pendingSave = null;
const invalidJSON = new Set();
const SECTIONS = [
  ["overview", "Обзор", "Состояние и публикации", []],
  ["assistant","ИИ-ассистент","Управление настройками через подключённую модель.",[]],
  ["publication","Другие соцсети","Подключи дополнительные площадки, если они нужны.",["publication"]],
  [
    "telegram",
    "Telegram",
    "Подключи бота, укажи администраторов и получателей. ID администратора — это твой аккаунт, а ID получателя — чат или канал, куда будут приходить новости.",
    ["telegram"],
  ],
  [
    "ai",
    "Искусственный интеллект",
    "Укажи URL, ключ и название модели своего API.",
    ["ai", "custom", "backup_ai"],
  ],
  [
    "news",
    "Источники новостей",
    "RSS и публичные Telegram-каналы работают без API-ключа. Новостные API включай только при наличии ключа. У каждого источника свои ограничения; необязательно подключать все сразу.",
    ["news_sources"],
  ],
  [
    "digest",
    "Содержание постов",
    "Определи темы, количество и глубину обработки. Больше кандидатов и более длинные описания увеличивают расход токенов.",
    ["digest"],
  ],
  [
    "images",
    "Фото к публикациям",
    "Подбирай фотографию по ключевым словам заголовка и текста. Для Unsplash нужен Access Key.",
    ["images"],
  ],
  [
    "schedule",
    "Расписание",
    "Задай интервал сбора новостей и отдельную паузу между публикациями в минутах. Одинаковые значения дают фиксированную паузу, разные — случайную. Для cron установи оба интервала в 0.",
    ["schedule"],
  ],
  [
    "updates",
    "Автообновление",
    "Обновление выполняется из выбранной ветки GitHub под PM2/systemd. Проверка не чаще раза в минуту. Настройки и база сохраняются.",
    ["updates"],
  ],
  [
    "monitoring",
    "Цены и лимиты",
    "Это локальный учёт расходов, а не баланс провайдера. Для своего API обязательно укажи отдельные цены входа и выхода за миллион токенов.",
    ["monitoring"],
  ],
  [
    "web",
    "Веб-панель",
    "Пароль можно сменить здесь. Подключение другого домена выполняется через установщик.",
    ["web"],
  ],
];
const META = {
  auto_hashtags:["Автоматические хэштеги","Добавлять ключевые слова заголовка в конце поста Mastodon"],
  hashtag_count:["Количество хэштегов","От 1 до 5"],
  vk:["ВКонтакте","Токен с правом wall.post и положительный ID сообщества"],
  mastodon:["Mastodon","Адрес любого совместимого сервера и токен с правом write:statuses"],
  group_id:["ID сообщества","Числовой ID без минуса"],
  visibility:["Видимость","Кто сможет видеть публикацию"],
  max_chars:["Лимит символов","Укажи лимит площадки"],
  mastodon_api:["Mastodon API","Личная лента, список, хэштег или публичная лента"],
  timeline:["Тип ленты","Выбери ленту для сбора новостей"],
  list_id:["ID списка","Числовой ID списка Mastodon"],
  hashtag:["Хэштег","Без символа #"],
  fallback_only:["Только запасной источник","Запрашивать при недостатке свежих новостей"],
  server:["Сервер","HTTPS-адрес Mastodon"],
  quality_review:["Редакционная проверка","Оценка фактов, актуальности, рекламы и противоречий перед публикацией"],
  audience_region:["Регион аудитории","Региональная модерация — не юридическая гарантия"],
  audience_age:["Возраст аудитории","Семейный или взрослый контент"],
  moderation_topics:["Ограничения аудитории","Темы, требующие исключения из автоматических публикаций"],
  primary_sources:["Первоисточники","Домены и названия официальных источников"],
  emoji_enabled:["Эмодзи в новостях","Разрешить ИИ добавлять эмодзи по смыслу"],
  emoji_max:["Максимум эмодзи","Количество на одну новость, от 0 до 10"],
  emoji_premium:["Премиум-эмодзи","Использовать загруженные наборы"],
  editor_prompt:["Редактор промпта","Дополнительные инструкции редакции"],
  source_priority:["Приоритет источников","Домены или точные названия в порядке приоритета"],
  source_blacklist:["Чёрный список","Домены или точные названия"],
  verify_sources:["Сопоставление источников","Публиковать только при совпадении нескольких источников"],
  min_sources:["Минимум источников","Количество разных доменов"],
  merge_news:["Объединение новостей","Передавать связанные материалы ИИ"],
  merge_similarity:["Порог сходства","От 0 до 1"],
  original_images:["Оригинальные изображения","Использовать изображения статьи"],
  login_notifications:["Уведомления о входах","Отправлять администраторам"],
  telegram: [
    "Telegram",
    "Для канала назначь бота администратором с правом публикации. Для личных сообщений сначала отправь ему /start.",
  ],
  bot_token: [
    "Токен бота",
    "Получается в @BotFather командой /newbot. Это секретный ключ вида 123456789:AA…; имя бота вместо токена не подходит.",
  ],
  allowed_user_ids: [
    "Администраторы бота",
    "Твои положительные числовые Telegram ID. Несколько ID введи по одному на строку или через запятую. Не указывай здесь ID канала.",
  ],
  targets: [
    "Получатели публикаций",
    "Добавь канал, группу или личный чат. Каждый включённый получатель получает новости автоматически; выключенный остаётся в настройках.",
  ],
  type: [
    "Тип получателя",
    "Канал: публикации подписчикам. Супергруппа/группа: общий чат. Личные сообщения: твой аккаунт после команды /start.",
  ],
  chat_id: [
    "ID или @имя получателя",
    "Для канала подходит @public_channel или ID вида -1001234567890. Для личных сообщений нужен положительный ID пользователя.",
  ],
  name: [
    "Название для себя",
    "Любое понятное название. Оно помогает различать подключения и не меняет имя канала в Telegram.",
  ],
  enabled: [
    "Включено",
    "Выключенный источник или получатель не используется. Для выбранного ИИ-провайдера включение обязательно.",
  ],
  footer_text: [
    "Подпись под постами",
    "HTML-подпись в конце публикации. Поддерживаются форматирование, ссылки, премиум-эмодзи и пустые строки. Если подпись начинается с переносов, они задают отступ от новости. Отправь эмодзи в личный чат с ботом или используй /emoji, затем вставь полученный HTML.",
  ],
  parse_mode: [
    "Формат обычных сообщений",
    "Оставь HTML: бот формирует HTML-разметку. Формат ИИ-постов выбирается отдельно в разделе искусственного интеллекта.",
  ],
  disable_web_page_preview: [
    "Отключить превью ссылок",
    "Если включено, обычные сообщения не будут содержать карточку предпросмотра сайта. Rich Messages обрабатывают ссылки своим способом.",
  ],
  ai: [
    "Выбор провайдера",
    "Одновременно используется одно подключение. Выбери провайдер, затем заполни его раздел ниже.",
  ],
  provider: [
    "Провайдер ИИ",
    "Подключение к любому OpenAI-совместимому API.",
  ],
  format: [
    "Формат ИИ-постов",
    "Rich HTML поддерживает таблицы, заголовки и раскрываемые блоки. Обычный HTML подходит для простых сообщений; таблицы оформляются текстом.",
  ],
  backup_ai: ["Резервная модель ИИ", "Используется автоматически, если основная модель не ответила или вернула ошибку."],
  custom: [
    "Своё подключение",
    "Здесь можно указать OpenAI-совместимый API. Для пользовательского JSON-источника задаются URL, метод и пути к данным.",
  ],
  base_url: [
    "Базовый адрес сервиса",
    "Базовый адрес API с нужной версией, например https://api.example.com/v1. В своём API также можно указать полный /chat/completions.",
  ],
  api_key: [
    "API-ключ",
    "Секретный ключ выбранного сервиса. Он отправляется серверу только при сохранении и не возвращается в браузер.",
  ],
  model: [
    "Модель",
    "Точный идентификатор из каталога сервиса, например gemini-2.5-flash-lite. Название должно быть доступно по указанному API-ключу.",
  ],
  timeout_ms: [
    "Ожидание ответа, миллисекунды",
    "90000 означает 90 секунд. Слишком маленькое значение может прерывать медленную генерацию.",
  ],
  max_output_tokens: [
    "Максимум выходных токенов",
    "Лимит всего ответа модели, включая все новости и возможные рассуждения. При обрыве JSON увеличь лимит или сократи выпуск.",
  ],
  temperature: [
    "Температура",
    "Меньше — более предсказуемый текст. Для моделей без поддержки температуры оставь параметр незаданным.",
  ],
  token_parameter: [
    "Поле лимита токенов",
    "Обычный лимит подходит большинству сервисов. Для моделей с рассуждениями может требоваться лимит всего ответа. Выбери по документации сервиса.",
  ],
  news_sources: [
    "Источники",
    "Бот получает описания из RSS и API; полные тексты по произвольным ссылкам автоматически не скачиваются.",
  ],
  channels: [
    "Публичные Telegram-каналы",
    "По одному на строку: @канал или https://t.me/s/канал. До 30 каналов.",
  ],
  max_posts: [
    "Публикаций на канал",
    "Количество последних текстовых публикаций (1–20).",
  ],
  reddit: ["Reddit", "Публичные RSS-ленты сообществ. Доступность зависит от Reddit."],
  subreddits: ["Сообщества Reddit", "Например r/technology, по одному на строку."],
  mastodon: ["Mastodon", "RSS публичных аккаунтов и хештегов."],
  feeds: ["Адреса Mastodon", "Например https://mastodon.social/@user или https://mastodon.social/tags/technology."],
  google_news: ["Google News", "Поиск новостей через неофициальные RSS-ленты."],
  queries: ["Поисковые запросы", "Например кибербезопасность или искусственный интеллект. По одному на строку."],
  limit: ["Публикаций на источник", "От 1 до 50."],
  post_buttons_enabled: ["Кнопки под публикациями","Разрешает добавлять кнопки со ссылками при ручном редактировании новости в Telegram."],
  max_post_chars: ["Лимит символов поста", "0 — без дополнительного ограничения. 100–4096 — максимум видимых символов сообщения, включая подпись и источник."],
  rss_feeds: [
    "RSS-ленты",
    "Полные HTTP(S)-адреса RSS, по одному на строку. Например https://habr.com/ru/rss/all/all/. Ключ не требуется.",
  ],
  newsapi: [
    "NewsAPI",
    "Дополнительный источник новостей. Включи его и укажи собственный API-ключ.",
  ],
  gnews: [
    "GNews",
    "Дополнительный источник. Язык, страна и категории ограничивают получаемую выборку.",
  ],
  mediastack: [
    "Mediastack",
    "API новостей. Доступные языки и квоты зависят от тарифа.",
  ],
  categories: [
    "Категории",
    "Категории API через запятую или по одной на строку, например technology и science. Названия должны поддерживаться сервисом.",
  ],
  language: ["Язык", "Код языка материалов, например ru для русского."],
  country: [
    "Страна",
    "Код страны, например ru. Поддержка зависит от новостного API.",
  ],
  page_size: [
    "Размер выборки",
    "Максимальное число материалов на запрос. Увеличение может расходовать квоту источника.",
  ],
  url: ["URL источника", "Полный HTTP(S)-адрес RSS-ленты или JSON API."],
  method: [
    "HTTP-метод",
    "Обычно GET. Используй POST только если его требует твой источник.",
  ],
  headers: [
    "Заголовки запроса",
    'JSON-объект заголовков: например {"Accept":"application/json"}. Authorization считается секретным полем.',
  ],
  params: [
    "Параметры запроса",
    "JSON-объект параметров API. Не указывай секреты в адресах, доступных посторонним.",
  ],
  items_path: [
    "Путь к списку новостей",
    "Путь внутри JSON-ответа, например articles или data.items.",
  ],
  fields: [
    "Поля JSON-источника",
    "Пути к заголовку, описанию, ссылке и времени внутри каждого элемента ответа.",
  ],
  title: [
    "Заголовок",
    "Имя или путь поля заголовка в ответе собственного источника.",
  ],
  description: [
    "Описание",
    "Имя или путь поля короткого описания в JSON-ответе.",
  ],
  published_at: [
    "Время публикации",
    "Имя или путь поля даты в JSON-ответе источника.",
  ],
  source: ["Источник", "Имя или путь поля названия издания в JSON-ответе."],
  digest: ["Выпуск", "Настройки общего выпуска и отдельных публикаций."],
  mode: [
    "Режим публикации",
    "«Отдельные посты»: каждая новость отдельным сообщением. «Дайджест»: все новости одним сообщением.",
  ],
  items_count: [
    "Всего новостей",
    "Сумма российских и международных новостей должна совпадать с этим числом.",
  ],
  russia_focused: [
    "Российских новостей",
    "Сколько материалов, связанных с Россией, включать в выпуск.",
  ],
  international: [
    "Международных новостей",
    "Сколько остальных материалов включать в выпуск.",
  ],
  exclude_only: ["Все темы, кроме исключённых","Не учитывать список интересующих тем. Отбирать свежие новости любых тематик, кроме исключённых."],
  keywords: [
    "Интересующие темы",
    "Слова и темы для отбора. Они помогают ИИ и локальному фильтру оценить подходящие материалы.",
  ],
  exclude_keywords: [
    "Исключить темы",
    "Материалы с этими словами отбрасываются до генерации.",
  ],
  lookback_hours: [
    "Возраст новостей, часы",
    "Материалы старше этого значения не используются. 48 означает последние двое суток.",
  ],
  max_candidates_for_llm: [
    "Кандидатов передать ИИ",
    "Число свежих материалов в одном запросе. Меньше кандидатов — дешевле обработка, но меньше выбор.",
  ],
  dedup_similarity: [
    "Порог похожести",
    "Значение от 0 до 1. Чем ниже, тем строже отбор похожих заголовков; 0.86 — исходное значение.",
  ],
  memory_days: [
    "История публикаций, дни",
    "Сколько дней хранить сведения о ранее отправленных материалах.",
  ],
  max_llm_calls_per_run: [
    "Максимум вызовов ИИ",
    "Ограничение повторной обработки за выпуск. Запасной сценарий может делать дополнительные платные запросы.",
  ],
  max_input_chars_per_item: [
    "Символов исходника на новость",
    "Какую часть описания передавать модели. Больший объём расходует больше входных токенов.",
  ],
  inline_url: [
    "Ссылка прямо в тексте",
    "Для обычной карточки добавляет открытый URL вместо ссылки в заголовке. Оформленный ИИ-пост сохраняет свои ссылки.",
  ],
  show_source: [
    "Источник и ссылка на статью",
    "Вставляет ссылку на оригинал внутрь заголовка, преимущественно на глагол. Отдельная строка источника не добавляется.",
  ],
  schedule: ["Расписание", "Время работы считается в заданном часовом поясе."],
  cron: [
    "Cron-выражение",
    "Например 0 * * * * — каждый час. Используется только при минимальном интервале 0.",
  ],
  timezone: [
    "Текущее местное время",
    "Укажи время на своих часах. Смещение рассчитывается автоматически для расписания и тихих часов.",
  ],
  post_interval_min_minutes: ["Минимальная пауза между постами, мин", "0 вместе с максимумом отключает паузу. 60 минут = 1 час."],
  post_interval_max_minutes: ["Максимальная пауза между постами, мин", "Одинаковые значения — фиксированная пауза, разные — случайная. Например 1 и 5."],
  quiet_enabled: ["Тихие часы","Не публиковать в заданное время"],
  quiet_start: ["Начало тихих часов","ЧЧ:ММ, часовой пояс расписания"],
  quiet_end: ["Конец тихих часов","ЧЧ:ММ"],
  translate_to_russian: ["Перевод на русский","Перевод иностранных новостей через ИИ"],
  fulltext: ["Полнотекстовый парсинг","Получение текста публичных HTTPS-статей"],
  max_articles: ["Количество статей","Максимум за выпуск"],
  max_chars: ["Длина статьи","Максимум символов"],
  daily_ai_usd: ["Лимит ИИ в сутки, USD","0 — без ограничения"],
  monthly_ai_usd: ["Лимит ИИ в месяц, USD","0 — без ограничения"],
  interval_min_minutes: [
    "Минимальная пауза, минуты",
    "30 означает не раньше чем через 30 минут. Поставь 0, чтобы использовать cron.",
  ],
  interval_max_minutes: [
    "Максимальная пауза, минуты",
    "Не меньше минимальной. При 30 и 60 бот выбирает случайную паузу в этом диапазоне.",
  ],
  updates: [
    "GitHub-обновления",
    "Проверка и установка новых коммитов. Ручные изменения файлов могут блокировать обновление.",
  ],
  autoInstall: [
    "Устанавливать автоматически",
    "Если выключено, бот только проверяет наличие новой версии.",
  ],
  intervalSeconds: [
    "Проверка каждые, секунды",
    "Минимум 60. Проверка не зависит от расписания публикаций.",
  ],
  repository: [
    "GitHub-репозиторий",
    "Формат owner/name. По умолчанию romanich237/NewsDigestBot.",
  ],
  branch: [
    "Ветка",
    "Обычно main. Для Git-установки должна совпадать с текущей рабочей веткой.",
  ],
  monitoring: [
    "Учёт API",
    "Оценка расходов хранится локально и может отличаться от счёта провайдера.",
  ],
  currency: [
    "Курс валюты",
    "Фиксированный курс для приблизительного перевода расходов в рубли.",
  ],
  usd_rub: [
    "Рублей за доллар",
    "Курс задаётся вручную и не обновляется автоматически.",
  ],
  usd_per_million_tokens: [
    "Цена миллиона токенов, USD",
    "Общая ставка, если не заданы разные цены входа и выхода.",
  ],
  input_usd_per_million: [
    "Вход: USD за миллион токенов",
    "Цена отправленных модели данных. Укажи цену своего API.",
  ],
  output_usd_per_million: [
    "Выход: USD за миллион токенов",
    "Цена сгенерированного ответа. Для собственного API укажи тариф своего провайдера.",
  ],
  free_limits: [
    "Квоты провайдеров",
    "Справочные значения для статистики. Они не изменяют тариф и не гарантируют бесплатные запросы.",
  ],
  requests: [
    "Количество запросов",
    "Справочная квота сервиса на указанный период.",
  ],
  period: [
    "Период квоты",
    "Период действия квоты запросов.",
  ],
  note: ["Примечание", "Пояснение, которое будет видно в статистике API."],
  web: [
    "Доступ к панели",
    "Панель остаётся включённой при сохранении, чтобы не потерять доступ.",
  ],
  domain: [
    "Домен",
    "Адрес, открываемый в браузере. Домен и SSL меняются через установщик.",
  ],
  password: [
    "Новый пароль панели",
    "Оставь пустым, чтобы сохранить пароль. После смены потребуется войти заново.",
  ],
  token: ["Токен доступа", "Секретный ключ API площадки. Не показывается после сохранения."],
  images: [
    "Фото по ключевым словам",
    "Изображения ищутся по заголовку и описанию. Автор и Unsplash указываются при отправке.",
  ],
  access_key: [
    "Ключ доступа Unsplash",
    "Создай приложение в Unsplash Developers. Ключ скрывается после сохранения.",
  ],
  orientation: [
    "Ориентация фото",
    "Горизонтальная лучше подходит для постов Telegram.",
  ],
  per_post: [
    "Фото для каждого поста",
    "Для отдельных публикаций подбирать своё фото. У дайджеста используется фото первой новости.",
  ],
};
const ENUMS = {
  "ai.provider": [
    ["custom", "Свой API"],["openai","ChatGPT (OpenAI)"],["gemini","Google Gemini"],
  ],
  "ai.format": [
    ["rich_html", "Расширенное оформление — таблицы и блоки"],
    ["html", "Обычное оформление"],
  ],
  "digest.mode": [
    ["single", "Отдельные посты"],
    ["digest", "Общий дайджест"],
  ],
  "telegram.parse_mode": [["HTML", "Форматированный текст (HTML)"]],
  "backup_ai.token_parameter": [["max_tokens", "Обычный лимит токенов"], ["max_completion_tokens", "Лимит ответа с рассуждениями"]],
  "custom.token_parameter": [
    ["max_tokens", "Обычный лимит токенов"],
    ["max_completion_tokens", "Лимит ответа с рассуждениями"],
  ],
  "schedule.timezone": window.PanelFields.timezones,
  "images.provider": [["unsplash", "Unsplash"]],
  "images.orientation": [
    ["landscape", "Горизонтальная"],
    ["portrait", "Вертикальная"],
    ["squarish", "Квадратная"],
  ],
};
const HIDDEN = new Set([
  "web.port",
  "web.host",
  "web.auto_ssl",
  "web.ssl_email",
  "web.random_port",
  "web.enabled",
]);
const LOCKED = new Set([
  "web.enabled",
  "web.host",
  "web.port",
  "web.domain",
  "web.auto_ssl",
  "web.random_port",
]);
const secret = (key) =>
  /^(bot_token|api[_-]?key|access_key|password|token|secret|authorization)$/i.test(
    key,
  );
function node(tag, attrs = {}, text) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") el.className = value;
    else el.setAttribute(key, value);
  }
  if (text !== undefined) el.textContent = text;
  return el;
}
function message(text, error = false) {
  $("message").textContent = text;
  $("message").className = error ? "error" : "";
  $("message").hidden = false;
  window.scrollTo({
    top: 0,
    behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      ? "auto"
      : "smooth",
  });
}
async function api(url, data) {
  const r = await fetch(url, {
    method: data ? "POST" : "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: data ? JSON.stringify(data) : undefined,
  });
  let result;
  const raw = await r.text();
  try { result = JSON.parse(raw); }
  catch {
    if (r.status === 401) {
      $("app").hidden = true;
      $("login").hidden = false;
    }
    const explanation = [502,503,504].includes(r.status)
      ? "Сервер временно недоступен или превышено время ожидания. Проверь статус выпуска перед повторной публикацией."
      : "Сервер вернул ответ вместо данных JSON.";
    throw new Error(explanation + " (HTTP " + r.status + ")");
  }
  if (r.status === 401) {
    $("app").hidden = true;
    $("login").hidden = false;
  }
  if (!r.ok)
    throw new Error([result.error, ...(result.errors || [])].join("\n"));
  return result;
}
function markDirty(value = true) {
  dirty = value;
  if (value) editGeneration++;
  $("saveStatus").textContent = value
    ? "Сохраняем черновик…"
    : "Все изменения сохранены";
  document.querySelector(".savebar").classList.toggle("dirty", value);
  if (value) {
    clearTimeout(autoSaveTimer);
    if (!setupRequired) autoSaveTimer = setTimeout(() => save(), 1200);
  }
}
function setValue(parts, value) {
  markDirty();
  let at = config;
  for (const part of parts.slice(0, -1)) at = at[part];
  at[parts.at(-1)] = value;
}
function localClock(zone,now=new Date()) {
  return new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
}
function zoneFromClock(clock,now=new Date(),preferred=[]) {
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))throw new Error("Введи время в формате ЧЧ:ММ.");
  const [h,m]=clock.split(":").map(Number);
  const raw=h*60+m-now.getUTCHours()*60-now.getUTCMinutes();
  const offsets=[raw,raw-1440,raw+1440].filter(x=>x>=-720&&x<=840);
  const zones=[...preferred,...Array.from({length:27},(_,i)=>i-12).map(x=>x===0?"UTC":"Etc/GMT"+(x>0?"-":"+")+Math.abs(x)), "Asia/Kolkata","Asia/Kathmandu","Asia/Kabul","Asia/Tehran","Asia/Yangon","Australia/Darwin","Australia/Eucla","Pacific/Chatham","Australia/Adelaide","America/St_Johns","Pacific/Marquesas"];
  const match=zones.find(zone=>{
    try {
      const [zh,zm]=localClock(zone,now).split(":").map(Number);
      const distance=Math.abs(zh*60+zm-h*60-m);
      return Math.min(distance,1440-distance)<=3;
    }catch{return false;}
  });
  if(!match||!offsets.length)throw new Error("Не удалось определить смещение. Проверь текущее время и попробуй ещё раз.");
  return match;
}

function renderField(key, value, parts, parent) {
  const full = parts.join(".");
  if(full==="digest.emoji_catalog"){
    const box=node("div",{class:"group"});
    box.append(node("h2",{},"Наборы премиум-эмодзи"));
    const pack=node("input",{placeholder:"https://t.me/addemoji/Название"});
    const load=node("button",{type:"button",class:"secondary"},"Загрузить набор");
    const status=node("p",{class:"help"});
    const area=node("textarea",{rows:5,placeholder:"ID|эмодзи"});
    area.value=(value||[]).join("\n");
    area.oninput=()=>setValue(parts,area.value.split("\n").filter(Boolean).slice(0,200));
    load.onclick=async()=>{load.disabled=true;try{const result=await api("/api/test/emoji-pack",{config,pack:pack.value});const rows=[...new Map([...area.value.split("\n").filter(Boolean),...result.rows].map(x=>[x.split("|")[0],x])).values()].slice(0,200);area.value=rows.join("\n");setValue(parts,rows);status.textContent=result.title+": сохранено "+rows.length+" эмодзи. Сохрани настройки.";}catch(e){status.textContent=e.message;}finally{load.disabled=false;}};
    box.append(pack,load,status,area);parent.append(box);return;
  }
  if(full==="digest.keywords" && config.digest.exclude_only) return;
  if (HIDDEN.has(full) || full === "digest.max_post_chars" || key==="extra_keys") return;
  if(key==="api_key" && /^(custom|openai|gemini|backup_ai|news_sources)\./.test(full)) {
    let owner=config;for(const part of parts.slice(0,-1))owner=owner[part];
    const wrap=node("div",{class:"group"});wrap.append(node("h2",{},"Дополнительные API-ключи"),node("p",{class:"help"},"Резервные ключи используются при ошибке авторизации или квоты основного ключа."));
    const list=owner.extra_keys||[];
    list.forEach((item,i)=>{const row=node("div",{class:"array-item"}),input=node("input",{type:"password",autocomplete:"new-password",placeholder:"Ключ "+(i+2)}),remove=node("button",{type:"button",class:"secondary"},"Удалить");input.value=item.api_key||"";input.oninput=()=>{item.api_key=input.value.trim();markDirty();};remove.onclick=()=>{list.splice(i,1);markDirty();show(current);};row.append(input,remove);wrap.append(row);});
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить API-ключ");add.disabled=list.length>=10;add.onclick=()=>{owner.extra_keys=list;list.push({key_id:crypto.randomUUID(),api_key:""});markDirty();show(current);};wrap.append(add);parent.append(wrap);
  }
  let meta = META[key] || [
    "Дополнительный параметр",
    "Дополнительная настройка. Значение сохраняется в конфигурации сервера.",
  ];
  if (full === "ai.web_search") { if (!["openai","gemini"].includes(config.ai?.provider)) return; meta=["Поиск новостей в интернете","Дополнительный поиск при нехватке новостей. Может тарифицироваться отдельно; при включённом бюджете ИИ поиск отключается."]; }
  if (full === "openai") meta=["ChatGPT (OpenAI)","Ключ с platform.openai.com и модель API."];
  if (full === "gemini") meta=["Google Gemini","Ключ из Google AI Studio и модель API."];
  if (full === "telegram.max_post_chars") meta = ["Лимит публикации в Telegram","100–4096 видимых символов, включая подпись. Ограничение не влияет на другие соцсети."];
  if (full === "publication.vk.max_chars") meta = ["Лимит публикации ВКонтакте","100–4096 символов вместе со ссылкой на оригинал."];
  if (full === "publication.mastodon.max_chars") meta = ["Лимит публикации Mastodon","100–10000 символов вместе со ссылкой и хэштегами. Укажи не больше лимита своего сервера (обычно 500)."];
  if (parts[0] === "news_sources" && key === "language") meta = ["Язык новостей","Выбери язык материалов. Код сохраняется автоматически."];
  if (parts[0] === "news_sources" && key === "country") meta = ["Страна","Выбери страну, по которой искать новости. Доступность зависит от источника."];
  if (parts[0] === "news_sources" && key === "page_size") meta = ["Новостей за запрос","Выбери готовое количество или введи своё. Ограничения зависят от тарифа источника."];
  if(full==="news_sources.hacker_news") meta=["Hacker News","IT, программирование, ИИ и стартапы. API-ключ не нужен."];
  if(full==="news_sources.currents") meta=["Currents API","Новости через API-ключ. Не более 250 запросов в сутки."];
  if(full==="monitoring.free_limits.currents") meta=["Currents API","Локальная суточная квота."];
  if(full==="news_sources.hacker_news.feed") meta=["Лента","Выбери тип новостей."];
  if(full==="news_sources.hacker_news.min_score") meta=["Минимальный рейтинг","Отсеивание материалов по числу голосов."];
  if(full==="news_sources.hacker_news.limit") meta=["Размер выборки","Число проверяемых материалов, от 1 до 50."];
  if (full === "news_sources.telegram") meta = ["Telegram-каналы", "Добавляй каждый канал отдельной строкой и проверяй, открыт ли он для публичного просмотра. Приватные каналы нельзя прочитать через публичную ленту t.me/s."];
  if (key === "type" && parts[0] === "news_sources")
    meta = [
      "Формат источника",
      "RSS — обычная новостная лента. JSON API — ответ сервера, для которого ниже задаются пути к списку новостей и его полям.",
    ];
  if(full==="news_sources.telegram.channels"&&Array.isArray(value)) {
    const wrap=node("div",{class:"group"});
    wrap.append(node("h2",{},"Telegram-каналы"),node("p",{class:"help"},"Каждый канал — отдельная строка. Поддерживаются @username и ссылки https://t.me/username. Нажми «Проверить», чтобы определить публичный или приватный канал."));
    if(!value.length)wrap.append(node("p",{class:"empty"},"Каналы ещё не добавлены."));
    value.forEach((channel,index)=>{
      const box=node("div",{class:"array-item"});
      const heading=node("div",{class:"item-heading"});
      const fallbackTitle=v=>String(v||"").trim().replace(/^https:\/\/t\.me\/(?:s\/)?/i,"").replace(/^@/,"")||"Новый канал";
      const channelHeading=node("h2",{},fallbackTitle(channel));
      heading.append(channelHeading);
      const loadTitle=async(candidate)=>{
        if(!candidate)return;
        try{const result=await api("/api/telegram-channel-title",{channel:candidate});if(input.value.trim()===candidate&&result.title)channelHeading.textContent=result.title;}catch{}
      };
      const remove=node("button",{type:"button",class:"secondary remove"},"Удалить");
      remove.onclick=()=>{value.splice(index,1);markDirty();show(current);};
      heading.append(remove);box.append(heading);
      const input=node("input",{type:"text",autocomplete:"off",placeholder:"@username или https://t.me/username"});
      input.value=channel||"";
      input.oninput=()=>{value[index]=input.value.trim();channelHeading.textContent=fallbackTitle(input.value);markDirty();};
      input.onchange=()=>loadTitle(input.value.trim());
      void loadTitle(input.value.trim());
      const controls=node("div",{class:"actions"});
      const check=node("button",{type:"button",class:"secondary"},"Проверить канал");
      const status=node("p",{class:"help"},"Статус не проверен.");
      check.onclick=async()=>{
        const candidate=input.value.trim();
        if(!candidate){status.textContent="Сначала укажи канал.";return;}
        check.disabled=true;check.textContent="Проверяем…";status.textContent="Проверяем публичность и доступность Telegram…";
        try{
          const result=await api("/api/test/telegram-channel",{config,channel:candidate});
          if(input.value.trim()!==candidate)return;
          if(result.title)channelHeading.textContent=result.title;
          status.textContent=(result.isPrivate?"🔒 Приватный канал. ":"🌐 Публичный канал. ")+result.message+(Number.isInteger(result.textPosts)?" Текстовых постов: "+result.textPosts+".":"")+(result.botMember===true?" Бот добавлен в канал.":result.botMember===false?" Бот не добавлен в канал (для публичного парсинга это не требуется).":"");
          status.classList.toggle("invalid",!!result.isPrivate||!result.ok);
          status.classList.toggle("valid",!!result.ok&&!result.isPrivate);
        }catch(error){status.textContent="⚠️ "+error.message;status.classList.add("invalid");}
        finally{check.disabled=false;check.textContent="Проверить канал";}
      };
      controls.append(check);box.append(input,controls,status);wrap.append(box);
    });
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить канал");
    add.onclick=()=>{value.push("");markDirty();show(current);};
    wrap.append(add);parent.append(wrap);return;
  }
  if (
    Array.isArray(value) &&
    ((value[0] && typeof value[0] === "object") ||
      ["telegram.targets", "news_sources.custom"].includes(full))
  ) {
    const wrap = node("div", {
      class: `group ${full === "updates" ? "compact-group" : ""}`,
    });
    wrap.append(node("h2", {}, meta[0]), node("p", { class: "help" }, meta[1]));
    if (!value.length)
      wrap.append(node("p", { class: "empty" }, "Пока ничего не добавлено."));
    value.forEach((item, i) => {
      const box = node("div", { class: "array-item" });
      const heading = node("div", { class: "item-heading" });
      heading.append(
        node("h2", {}, item.name || `Получатель / источник ${i + 1}`),
      );
      const remove = node(
        "button",
        { type: "button", class: "secondary remove" },
        "Удалить из списка",
      );
      remove.onclick = () => {
        value.splice(i, 1);
        markDirty();
        show(current);
      };
      heading.append(remove);
      box.append(heading);
      Object.entries(item).filter(([k])=>full!=="telegram.targets"||!["footer_mode","footer_text"].includes(k)).forEach(([k,v])=>renderField(k,v,[...parts,i,k],box));
      if(full==="telegram.targets"){
        const footerBox=node("div",{class:"group target-footer"});
        footerBox.append(node("h2",{},"Подпись под постами"));
        const mode=node("select",{class:"footer-mode","aria-label":"Режим подписи"});
        for(const [id,label] of [["inherit","Общая подпись"],["custom","Своя подпись"],["none","Без подписи"]])mode.append(node("option",{value:id},label));
        mode.value=item.footer_mode||"inherit";
        const editor=node("div");
        const draw=()=>{editor.replaceChildren();if(mode.value==="custom")editor.append(window.PanelEditor.createHtmlEditor(item.footer_text||"",v=>{item.footer_text=v;markDirty();}));};
        mode.onchange=()=>{item.footer_mode=mode.value;markDirty();draw();};
        footerBox.append(mode,editor);draw();box.append(footerBox);
      }
      wrap.append(box);
    });
    const add = node(
      "button",
      { type: "button", class: "secondary" },
      full === "telegram.targets" ? "Добавить получателя" : "Добавить источник",
    );
    add.onclick = () => {
      value.push(
        full === "telegram.targets"
          ? { name: "Мой канал", type: "channel", chat_id: "", enabled: true }
          : {
              name: "Мой источник",
              enabled: false,
              type: "rss",
              url: "https://example.com/rss",
              method: "GET",
              headers: {},
              params: {},
              items_path: "items",
              fields: {
                title: "title",
                description: "description",
                url: "url",
                published_at: "publishedAt",
                source: "source",
              },
            },
      );
      markDirty();
      show(current);
    };
    wrap.append(add);
    parent.append(wrap);
    return;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const wrap = node("div", {
      class: `group ${full === "updates" ? "compact-group" : ""}`,
    });
    wrap.append(node("h2", {}, meta[0]), node("p", { class: "help" }, meta[1]));
    if (["headers", "params"].includes(key)) {
      jsonInput(value, parts, wrap);
    } else {
      const entries=Object.entries(value).filter(([k])=>!(full==="digest"&&k==="show_source"));
      const disabledGroup = value.enabled === false && (full.startsWith("news_sources.") || full.startsWith("publication.") || full==="backup_ai" || full==="images");
      const visible=disabledGroup?entries.filter(([k])=>k==="enabled"):entries;
      const basic=basicFields[full];
      if (basic) {
        const first=visible.filter(([k])=>basic.includes(k));
        const rest=visible.filter(([k])=>!basic.includes(k));
        const draw=([k,v],target)=>renderField(k,v,[...parts,k],target);
        first.forEach(item=>draw(item,wrap));
        if (rest.length) {
          const extra=fold(wrap,full==="news_sources"?"Другие источники и расширенные настройки":"Дополнительные настройки",full+"-extra");
          rest.forEach(item=>draw(item,extra));
        }
      } else visible.forEach(([k,v])=>renderField(k,v,[...parts,k],wrap));
    }
    parent.append(wrap);
    return;
  }
  const field = node("div", { class: "field" }),
    id = "field-" + ++sequence,
    copy = node("div", { class: "field-copy" }),
    control = node("div", { class: "field-control" });
  copy.append(node("label", { for: id }, meta[0]));
  let input;
  let choices = ENUMS[full];
  if(key==="audience_region") choices=[["global","Без региональных ограничений"],["ru","Россия"],["eu","Европейский союз"],["us","США"],["custom","Свои ограничения"]];
  if(key==="audience_age") choices=[["adult","Взрослая"],["family","Семейная"]];
  if(full==="news_sources.hacker_news.feed") choices=[["topstories","Популярные"],["newstories","Новые"],["beststories","Лучшие"]];
  const localeField = parts[0] === "news_sources" && ["language","country"].includes(key) && ["newsapi","gnews","mediastack","google_news","currents"].includes(parts[1]);
  if (localeField) {
    choices = window.PanelFields.localeChoices(parts[1],key);
    if (key === "country" && parts[1] === "gnews") choices.unshift(["","Все страны"]);
    if (!choices.some(([code])=>code===value)) choices.unshift([String(value ?? ""),"Текущее значение ("+(value || "не задано")+")"]);
    choices = [...choices,["__other__","Другой код…"]];
  }
  if (key === "visibility") choices = [["public","Для всех"],["unlisted","Без отображения в общих лентах"],["private","Только подписчики"]];
  if (key === "timeline") choices = [["home","Личная лента"],["list","Список"],["tag","Хэштег"],["public","Общая лента"],["local","Локальная лента сервера"]];
  if (key === "period") choices = [["day","День"],["month","Месяц"],["provider","По условиям сервиса"]];
  if (key === "method") choices = [["GET","Получение данных"],["POST","Отправка запроса"]];
  if (key === "type" && parts[0] === "telegram")
    choices = [
      ["channel", "Канал"],
      ["supergroup", "Супергруппа"],
      ["private", "Личные сообщения"],
      ["group", "Обычная группа"],
    ];
  if (key === "type" && parts[0] === "news_sources")
    choices = [
      ["rss", "RSS-лента"],
      ["json", "JSON API"],
    ];
  if (full === "schedule.timezone") {
    input=node("input",{id,type:"time",step:"60"});
    input.value=localClock(value);
    input.onchange=()=>{
      try {
        const zone=zoneFromClock(input.value,new Date(),[value,Intl.DateTimeFormat().resolvedOptions().timeZone]);
        setValue(parts,zone);
        input.value=localClock(zone);
      }catch(error){window.alert(error.message);input.value=localClock(parts.reduce((obj,k)=>obj?.[k],config));}
    };
  } else if (choices) {
    if (
      full === "schedule.timezone" &&
      !choices.some(([option]) => option === value)
    ) {
      choices = [
        [value, window.PanelFields.labelForTimezone(value)],
        ...choices,
      ];
    }
    input = node("select", { id });
    for (const [v, label] of choices)
      input.append(node("option", { value: v }, label));
    input.value = value;
    input.onchange = () => {
      if (localeField && input.value === "__other__") {
        const old = parts.reduce((obj,k)=>obj?.[k],config);
        const custom = window.prompt(key==="language"?"Код языка из двух букв":"Код страны из двух букв",old || "");
        if (!custom || !/^[a-z]{2}$/i.test(custom.trim())) { input.value=old; return; }
        const code=key==="country"&&parts[1]==="google_news"?custom.trim().toUpperCase():custom.trim().toLowerCase();
        if (![...input.options].some(o=>o.value===code)) input.insertBefore(node("option",{value:code},"Другой код ("+code+")"),input.lastChild);
        input.value=code;
      }
      setValue(parts, input.value);
      if (full === "ai.provider") {
        const provider = input.value;
        config[provider].enabled = true;
        show(current);
      }
    };
  } else if (typeof value === "boolean") {
    input = node("input", { id, type: "checkbox", role: "switch" });
    input.checked = value;
    input.setAttribute("aria-checked", String(value));
    input.onchange = () => {
      setValue(parts, input.checked);
      input.setAttribute("aria-checked", String(input.checked));
      if (key === "enabled" && ["news_sources","backup_ai","publication","images"].includes(parts[0])) show(current);
    };
  } else if (
    Array.isArray(value) &&
    full === "news_sources.newsapi.categories"
  ) {
    input = node("div", { id, class: "check-grid" });
    for (const [category, label] of window.PanelFields.newsApiCategories) {
      const option = node("label", { class: "check-option" }),
        box = node("input", { type: "checkbox", value: category });
      box.checked = value.includes(category);
      box.onchange = () =>
        setValue(
          parts,
          [...input.querySelectorAll("input:checked")].map(
            (item) => item.value,
          ),
        );
      option.append(box, node("span", {}, label));
      input.append(option);
    }
  } else if (key === "note") {
    input=node("textarea",{id,rows:3});
    input.value=value||"";
    input.oninput=()=>setValue(parts,input.value);
  } else if (Array.isArray(value)) {
    input = node("textarea", { id });
    input.value = value.join("\n");
    input.oninput = () =>
      setValue(
        parts,
        input.value
          .split(/[,\n]+/)
          .map((v) => v.trim())
          .filter(Boolean),
      );
  } else {
    const hidden = secret(key),
      numeric =
        typeof value === "number" ||
        key.endsWith("usd_per_million") ||
        key === "temperature";
    input = node("input", {
      id,
      type: hidden ? "password" : numeric ? "number" : "text",
      autocomplete: hidden ? "new-password" : "off",
    });
    if (numeric) input.step = "any";
    input.value = value ?? "";
    input.oninput = () =>
      setValue(
        parts,
        numeric
          ? input.value === ""
            ? null
            : Number(input.value)
          : input.value,
      );
    if (hidden && secrets.has(full))
      input.placeholder = "Ключ сохранён — оставь пустым";
  }
  if (LOCKED.has(full)) {
    input.disabled = true;
    input.classList.add("readonly");
  }
  const help = node(
    "p",
    { class: "help", id: id + "-help" },
    meta[1] +
      (secret(key) && secrets.has(full)
        ? " Ключ сохранён. Пустое поле оставляет его, «-» удаляет."
        : ""),
  );
  input.setAttribute?.("aria-describedby", id + "-help");
  copy.append(help);
  if (full === "telegram.footer_text")
    control.append(
      window.PanelEditor.createHtmlEditor(value, (newValue) =>
        setValue(parts, newValue),
      ),
    );
  else if (typeof value === "boolean") {
    const toggle = node("label", { class: "toggle", for: id });
    toggle.append(input, node("span", {}, value ? "Включено" : "Выключено"));
    const handler = input.onchange;
    input.onchange = () => {
      toggle.lastChild.textContent = input.checked ? "Включено" : "Выключено";
      handler();
    };
    control.append(toggle);
  } else if (key === "page_size" && parts[0] === "news_sources") {
    const presets = node("div",{class:"sample-presets"});
    const values = parts[1]==="currents"?[5,10,20,30,50]:parts[1] === "gnews" ? [5,10,20,50,100] : [10,20,30,50,100];
    input.min="1";
    input.max=parts[1]==="currents"?"50":"100";
    input.step="1";
    const sync = () => {
      for(const button of presets.children) {
        const selected=Number(button.dataset.value)===Number(input.value);
        button.classList.toggle("selected",selected);
        button.setAttribute("aria-pressed",String(selected));
      }
    };
    const change=input.oninput;
    input.oninput=()=>{sync();if(input.value!==""&&input.checkValidity())change();};
    for(const amount of values) {
      const button=node("button",{type:"button",class:"secondary"},String(amount));
      button.dataset.value=String(amount);
      button.onclick=()=>{input.value=String(amount);input.oninput();};
      presets.append(button);
    }
    sync();
    control.append(presets,input);
  } else control.append(input);
  if (key === "model" && ["custom","openai","gemini","backup_ai"].includes(parts[0])) {
    const provider = parts[0];
    const rows = node("div",{class:"model-rows"});
    const results = node("div",{class:"model-results"});
    let values = [...new Set((config[provider].models || []).filter(m=>m!==input.value))];
    let refreshCatalog = ()=>{};
    const saveModels = () => {
      setValue([provider,"models"],[...new Set(values.map(m=>m.trim()).filter(m=>m&&m!==input.value))]);
      refreshCatalog();
    };
    const renderRows = () => {
      rows.replaceChildren();
      values.forEach((model,i)=>{
        const row=node("div",{class:"model-row"});
        const field=node("input",{type:"text",placeholder:"Название модели",autocomplete:"off","aria-label":"Дополнительная модель "+(i+1)});
        field.value=model;
        field.oninput=()=>{values[i]=field.value;saveModels();};
        const up=node("button",{type:"button",class:"secondary","aria-label":"Поднять модель"},"↑");
        up.disabled=i===0;
        up.onclick=()=>{[values[i-1],values[i]]=[values[i],values[i-1]];saveModels();renderRows();};
        const remove=node("button",{type:"button",class:"secondary","aria-label":"Удалить модель"},"×");
        remove.onclick=()=>{values.splice(i,1);saveModels();renderRows();};
        row.append(field,up,remove);rows.append(row);
      });
      if(!values.length)rows.append(node("p",{class:"help"},"Дополнительных моделей нет."));
      add.disabled=values.length>=100;
    };
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить модель");
    add.onclick=()=>{if(values.length>=100)return;values.push("");renderRows();rows.querySelectorAll("input")[values.length-1]?.focus();};
    const originalInput=input.oninput;
    input.oninput=(event)=>{originalInput?.call(input,event);saveModels();};
    const load=node("button",{type:"button",class:"secondary"},"Получить список моделей");
    load.onclick=async()=>{
      load.disabled=true;results.textContent="Загрузка…";
      try{
        const data=await api("/api/test/models",{config,provider});
        const search=node("input",{type:"search",placeholder:"Поиск модели"});
        const list=node("div",{class:"model-catalog"});
        const count=node("p",{class:"help"});
        const render=()=>{
          list.replaceChildren();
          const selected=new Set(values.map(m=>m.trim()).filter(Boolean));
          count.textContent="Доступно: "+data.models.length+" · Выбрано дополнительных: "+selected.size;
          for(const model of data.models.filter(m=>m.toLowerCase().includes(search.value.toLowerCase()))){
            const label=node("label",{class:"check-option"});
            const check=node("input",{type:"checkbox"});
            check.checked=model===input.value||selected.has(model);
            check.disabled=model===input.value;
            check.onchange=()=>{
              if(check.checked){if(values.length>=100){check.checked=false;return;}values.push(model);}
              else values=values.filter(m=>m.trim()!==model);
              saveModels();renderRows();
            };
            label.append(check,node("span",{},model+(model===input.value?" (основная)":"")));list.append(label);
          }
        };
        refreshCatalog=render;search.oninput=render;
        results.replaceChildren(count,search,list);render();
      }catch(error){results.textContent=error.message;}finally{load.disabled=false;}
    };
    renderRows();
    control.append(node("p",{class:"help"},"Дополнительные модели используются при ошибке основной. Каждая модель — отдельная строка."),rows,add,load,results);
  }
  if (full === "telegram.bot_token") {
    const state = node(
      "span",
      { class: "validation-state" },
      "Введите токен для проверки",
    );
    control.append(state);
    input.oninput = () => {
      setValue(parts, input.value);
      input.classList.remove("valid", "invalid");
      state.textContent = "Проверяем…";
      clearTimeout(testTimer);
      testTimer = setTimeout(() => testTelegram(input, state), 700);
    };
  }
  field.append(copy, control);
  parent.append(field);
}
function jsonInput(value, parts, parent) {
  const area = node("textarea");
  area.value = JSON.stringify(value, null, 2);
  area.setAttribute("aria-label", "JSON параметров источника");
  area.oninput = () => {
    try {
      const parsed = JSON.parse(area.value);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
        throw new Error();
      setValue(parts, parsed);
      area.setCustomValidity("");
      invalidJSON.delete(parts.join("."));
    } catch {
      invalidJSON.add(parts.join("."));
      area.setCustomValidity("Нужен корректный JSON-объект");
    }
  };
  parent.append(area);
}
const setupSteps = ["telegram", "ai", "news"];
const setupHints = [
  "Создай бота через @BotFather, укажи свой Telegram ID и добавь канал или личный чат для публикаций. Бот должен иметь право отправлять сообщения.",
  "Укажи адрес API, ключ и точное имя модели. Остальные параметры можно оставить стандартными.",
  "Готовые RSS-ленты уже добавлены. Можно сразу запустить бота или подключить другие источники."
];
const basicFields = {
  telegram:["bot_token","allowed_user_ids","targets","footer_text","max_post_chars","post_buttons_enabled"],
  custom:["base_url","api_key","model","enabled"],
  openai:["api_key","model"],gemini:["api_key","model"],ai:["provider","web_search","format"],
  digest:["mode","items_count","russia_focused","international","exclude_only","keywords","exclude_keywords"],
  schedule:["interval_min_minutes","interval_max_minutes","post_interval_min_minutes","post_interval_max_minutes","timezone"],
  news_sources:["rss_feeds","telegram","hacker_news","currents"],
  web:["password","login_notifications","telegram_2fa"],
  images:["enabled","provider","access_key"]
};
const openGroups = new Set();
function fold(parent,title,key,initial=false) {
  const details=node("details",{class:"simple-fold"});
  details.open=openGroups.has(key) || initial;
  details.append(node("summary",{},title));
  const content=node("div",{class:"fold-content"});
  details.append(content);
  details.ontoggle=()=>{if(details.open)openGroups.add(key);else openGroups.delete(key);};
  parent.append(details);
  return content;
}
function setupIssue() {
  const t=config.telegram || {}, a=config[config.ai?.provider || "custom"] || {};
  const present=(key,value)=>secrets.has(key)||!!String(value||"").trim()&&!/^YOUR_/i.test(value);
  if (current==="telegram") {
    if(!present("telegram.bot_token",t.bot_token)) return "Введи токен бота из @BotFather.";
    if(!t.allowed_user_ids?.length || t.allowed_user_ids.some(id=>!/^\d+$/.test(String(id))||Number(id)<=0)) return "Укажи числовой ID администратора.";
    const targets=t.targets||[];
    if(!targets.some(x=>x.enabled!==false&&String(x.chat_id||"").trim())) return "Добавь хотя бы одного получателя публикаций.";
    if(targets.some(x=>!String(x.chat_id||"").trim())) return "Заполни адрес каждого получателя или удали пустую карточку.";
  }
  if(current==="ai") {
    if(!present((config.ai?.provider || "custom")+".api_key",a.api_key)) return "Введи ключ API модели.";
    if(!a.model||/^YOUR_/i.test(a.model)) return "Укажи название модели.";
    try { if(config.ai?.provider==="custom" && !["http:","https:"].includes(new URL(a.base_url).protocol)) throw Error(); } catch {return "Укажи корректный адрес API, начиная с https://.";}
    if(a.enabled===false) return "Включи основную модель.";
  }
  return "";
}
function setSetupMode(required) {
  setupRequired = required;
  document.body.classList.toggle("initial-setup", required);
  $("setupNotice").hidden = !required;
  $("navMore").hidden = required;
  $("navigation").classList.toggle("setup-nav",required);
  $("setupControls").hidden = !required;
  for (const button of $("navigation").children) button.hidden = required && !setupSteps.includes(button.dataset.section);
  for (const option of $("mobileNavigation").options) option.disabled = required && !setupSteps.includes(option.value);
  $("activate").hidden = required;
  $("saveDraft").hidden = required;
}
function show(name) {
  if (setupRequired && !setupSteps.includes(name)) name = "telegram";
  current = name;
  document.body.classList.toggle("assistant-page",name==="assistant");
  if (["images","updates","monitoring","web","publication"].includes(name)) { $("navigation").classList.add("expanded"); $("navMore").textContent="Меньше настроек"; $("navMore").setAttribute("aria-expanded","true"); }
  const step = setupSteps.indexOf(name);
  if (setupRequired) {
    $("setupProgress").textContent = "Шаг " + (step + 1) + " из " + setupSteps.length;
    $("setupHint").textContent = setupHints[step];
    $("setupMeter").value = step+1;
    $("setupStepNames").querySelectorAll("span").forEach((item,i)=>item.classList.toggle("selected",i===step));
    $("setupBack").hidden = step === 0;
    $("setupNext").textContent = step === setupSteps.length - 1 ? "Проверить и запустить" : "Продолжить";
  }
  $("mobileNavigation").value = name;
  $("pageName").textContent = SECTIONS.find((s) => s[0] === name)[1];
  for (const b of $("navigation").children) {
    b.classList.toggle("active", b.dataset.section === name);
    if (b.dataset.section === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  document.body.classList.toggle("overview-page",name==="overview");
  $("overview").hidden = name !== "overview";
  $("editor").hidden = name === "overview";
  if (name === "overview") return;
  const section = SECTIONS.find((s) => s[0] === name);
  $("sectionTitle").textContent = section[1];
  $("sectionDescription").textContent = setupRequired ? "" : section[2];
  $("fields").replaceChildren();
  if(name==="assistant"){renderAssistant();return;}
  const keys =
    name === "ai"
      ? [
          "ai",
          config.ai?.provider || "custom",
          "backup_ai",
        ]
      : section[3];
  for (const key of keys) {
    if (config[key] === undefined) continue;

    if (key==="backup_ai") {
      renderField(key,config[key],[key],fold($("fields"),"Резервная модель (необязательно)","backup-ai"));
    } else renderField(key, config[key], [key], $("fields"));
  }
  if (name === "telegram" && !setupRequired && config.digest?.show_source !== undefined) {
    const sourceGroup = node("div", { class: "group source-setting" });
    sourceGroup.append(
      node("h2", {}, "Ссылка на оригинал"),
      node(
        "p",
        { class: "help" },
        "Ссылка на оригинал внутри текста публикации. При отправке в Telegram ссылки на исходные Telegram-каналы не добавляются.",
      ),
    );
    renderField(
      "show_source",
      config.digest.show_source,
      ["digest", "show_source"],
      sourceGroup,
    );
    $("fields").append(sourceGroup);
  }
  if (name === "ai") {
    const test = node(
      "button",
      { type: "button", class: "secondary test-connection" },
      "Проверить модель",
    );
    test.onclick = () => testLlm(test, config.ai?.provider || "custom");
    $("fields").append(test);
    if (config.backup_ai?.enabled) {
      const backupTest = node("button", {type: "button", class: "secondary test-connection"}, "Проверить резервную модель");
      backupTest.onclick = () => testLlm(backupTest, "backup_ai");
      $("fields").append(backupTest);
    }
  }
}
async function loadConfig() {
  invalidJSON.clear();
  const data = await api("/api/config");
  config = data.config;
  secrets = new Set(data.secrets);
  csrf = data.csrf;
  revision = data.revision;
  markDirty(false);
  config.monitoring ??= {};
  for (const name of ["custom", "backup_ai"])
    config.monitoring[name] ??= {
      input_usd_per_million: null,
      output_usd_per_million: null,
    };
  $("login").hidden = true;
  $("app").hidden = false;
  setSetupMode(data.status.setup === true);
  show(setupRequired ? (setupSteps.includes(current) ? current : "telegram") : current);
  await refresh();
}
function renderServerStats(server) {
  if (!server) return;
  const gib = value => (value / 1073741824).toLocaleString("ru-RU",{maximumFractionDigits:2}) + " ГиБ";
  const set = (name,percent,detail) => {
    const valid = Number.isFinite(percent);
    $(name+"Value").textContent = valid ? percent.toLocaleString("ru-RU",{maximumFractionDigits:1})+"%" : "—";
    $(name+"Bar").value = valid ? Math.min(100,Math.max(0,percent)) : 0;
    $(name+"Detail").textContent = detail;
  };
  set("cpu",server.cpu?.percent,server.cpu?.cores+" логических ядер");
  for (const name of ["ram","disk"]) {
    const item=server[name];
    set(name,item?.total>0?100*item.used/item.total:null,item?.total>0?gib(item.used)+" из "+gib(item.total):"Нет данных");
  }
  $("serverSampleTime").textContent = "Обновлено: " + new Date(server.sampledAt).toLocaleTimeString("ru-RU") + " · раз в минуту";
}
let lastPublicationResult = null;
function renderPublicationJob(job) {
  if (!job) return;
  if (job.state === "running") {
    $("runNow").disabled = true;
    $("runNow").textContent = "Готовится выпуск…";
  } else {
    $("runNow").textContent = "Опубликовать сейчас ↗";
    if (lastPublicationResult !== job.id) {
      lastPublicationResult = job.id;
      if (job.state === "done") message("Отправлено сообщений: " + job.sent);
      if (job.state === "failed") message(job.error || "Ошибка публикации", true);
    }
  }
}
function renderApiStatistics(stats, fallback) {
  const root = $("report");
  if (!stats) { root.textContent = fallback || "Нет данных"; return; }
  const num = v => Number(v||0).toLocaleString("ru-RU");
  const money = v => Number(v||0).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:8});
  const el = (tag,cls,text) => node(tag,cls?{class:cls}:{},text);
  const card = (label,value,detail) => {
    const box=el("div","api-stat-card");
    box.append(el("span","",label),el("strong","",value),el("small","",detail));
    return box;
  };
  const totals=el("div","api-stat-grid");
  totals.append(card("Запросов",num(stats.totals.requests),"Все сервисы"),card("Токенов",num(stats.totals.tokens),"Входящие и исходящие"),card("Расходы","$"+money(stats.totals.usd),money(stats.totals.rub)+" ₽ · по заданным ценам"));
  const list=el("div","api-service-list");
  for(const s of stats.services) {
    const row=el("div","api-service-row");
    const info=el("div");
    info.append(el("strong","",s.name),el("small","",num(s.requests)+" запросов"));
    const tokens=el("div");
    tokens.append(el("span","",s.ai?num(s.total_tokens)+" токенов":"—"));
    if(s.ai) tokens.append(el("small","",num(s.prompt_tokens)+" вход / "+num(s.completion_tokens)+" выход"));
    const cost=el("div");
    cost.append(el("span","",s.ai?(s.priced?"$"+money(s.estimated_usd):"Цена не задана"):"—"));
    if(s.ai&&s.priced) cost.append(el("small","",money(s.estimated_rub)+" ₽"));
    row.append(info,tokens,cost);list.append(row);
  }
  if(!stats.services.length) list.append(el("p","","Пока нет запросов."));
  const budgets=el("div","api-stat-grid api-budget-grid");
  const b=stats.budget;
  budgets.append(card("Сегодня","$"+money(b.day),b.dayLimit?"Лимит $"+money(b.dayLimit):"Без лимита"),card("В этом месяце","$"+money(b.month),b.monthLimit?"Лимит $"+money(b.monthLimit):"Без лимита"));
  const quotas=el("div","api-quota-list");
  for(const q of stats.quotas) {
    const row=el("div","api-quota-row");
    const period={day:"за сутки",month:"за месяц",provider:"по тарифу"}[q.period]||"по тарифу";
    row.append(el("strong","",q.name),el("span","",(q.used===null?"—":num(q.used))+" / "+(q.limit?num(q.limit):"—")+" · "+period));
    if(q.used!==null&&q.limit>0) {
      const bar=node("progress",{max:100,value:Math.min(100,100*q.used/q.limit)});
      row.append(bar);
    }
    if(q.note) row.append(el("small","quota-note",q.note));
    quotas.append(row);
  }
  root.replaceChildren(totals,el("h3","","По сервисам"),list,el("h3","","Бюджет ИИ (UTC)"),budgets,el("h3","","Лимиты источников (UTC)"),quotas,el("p","api-stat-note","Расходы — расчёт по заданным ценам, а не баланс провайдера. "+(stats.unpriced?"Для некоторых моделей цена не задана. ":"")+"Лимиты считаются по локальным запросам бота."));
}
async function refresh() {
  try {
    const s = await api("/api/state");
    $("version").textContent = "v" + s.version;
    renderServerStats(s.server);
    $("connectionStatus").textContent = s.busy
      ? "Готовится выпуск"
      : s.ready
        ? "Бот работает"
        : "Публикации выключены";
    $("stateBadge").classList.toggle("ready", s.ready);
    $("stateTitle").textContent = s.setup
      ? "Заверши настройку бота"
      : s.ready
        ? "Бот включён"
        : "Бот остановлен";
    $("stateDescription").textContent =
      s.error ||
      (s.ready
        ? "Автопубликация включена. Можно изменить настройки или отправить выпуск вручную."
        : "Заполни настройки в разделах слева и нажми «Сохранить и включить бота». Публикации будут отправляться активным получателям по расписанию.");
    $("targetCount").textContent = s.targets;
    $("updateState").textContent = s.updates.error
      ? "Ошибка проверки"
      : s.updates.updateAvailable
        ? "Доступно обновление"
        : s.updates.checkedAt
          ? "Актуально"
          : "Ещё не проверено";
    renderApiStatistics(s.apiStatistics, s.report);
    $("runNow").disabled = !s.ready || s.busy || s.publicationJob?.state === "running";
    renderPublicationJob(s.publicationJob);
    if (!setupRequired) renderRoute();
  } catch (e) {
    if (!$("app").hidden) message(e.message, true);
  }
}
async function save(activate) {
  if (saveInFlight) {
    pendingSave = typeof activate === "boolean" ? activate : "auto";
    return;
  }
  if (invalidJSON.size) {
    if (typeof activate === "boolean")
      message("Исправь JSON параметров источника перед сохранением.", true);
    return;
  }
  for (const input of $("fields").querySelectorAll("textarea"))
    if (!input.reportValidity()) return;
  saveInFlight = true;
  const generation = editGeneration;
  const buttons = [$("activate"), $("saveDraft"), $("setupNext"), $("setupBack")];
  buttons.forEach((b) => (b.disabled = true));
  try {
    const payload = { config, revision };
    if (typeof activate === "boolean") payload.activate = activate;
    const result = await api("/api/config", payload);
    revision = result.revision || revision;
    if (generation === editGeneration) markDirty(false);
    if (typeof activate === "boolean") {
      if (result.reauth) { location.reload(); return; }
      message(result.message);
      await loadConfig();
      if (!setupRequired) show("overview");
    }
  } catch (e) {
    $("saveStatus").textContent = "Не удалось сохранить";
    if (typeof activate === "boolean") message(e.message, true);
  } finally {
    saveInFlight = false;
    buttons.forEach((b) => (b.disabled = false));
    if (pendingSave !== null) {
      const next = pendingSave;
      pendingSave = null;
      setTimeout(() => save(next === "auto" ? undefined : next), 0);
    }
  }
}
async function testTelegram(input, state) {
  try {
    const result = await api("/api/test/telegram", { config });
    input.classList.add("valid");
    input.classList.remove("invalid");
    state.textContent = result.username
      ? `Токен действителен: @${result.username}`
      : "Токен действителен";
  } catch (error) {
    input.classList.add("invalid");
    input.classList.remove("valid");
    state.textContent = error.message;
  }
}
async function testLlm(button, provider = "custom") {
  button.disabled = true;
  button.textContent = "Проверяем модель…";
  try {
    const result = await api("/api/test/llm", { config, provider });
    message(`Подключение работает: ${result.provider} / ${result.model}`);
  } catch (error) {
    message(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Проверить модель";
  }
}
$("loginForm").onsubmit = async (event) => {
  event.preventDefault();
  const button=$("loginForm").querySelector("button[type=submit]");
  if(button.disabled)return;
  button.disabled=true;
  try {
    const result = await api("/api/login", { password: $("password").value });
    $("password").value = "";
    if(result.pending){
      $("loginLink").href=result.link;
      $("loginCode").textContent=result.code;
      $("loginSecond").hidden=false;
      const until=Date.now()+300000;
      while(Date.now()<until){
        await new Promise(resolve=>setTimeout(resolve,2000));
        const state=await api("/api/login/confirm",{});
        if(state.ok){csrf=state.csrf; $("loginSecond").hidden=true; await loadConfig(); return;}
        if(state.state!=="pending")throw new Error("Вход отклонён или срок ссылки истёк");
      }
      throw new Error("Срок ссылки истёк");
    }
    csrf = result.csrf;
    await loadConfig();
  } catch (e) {
    $("loginError").textContent = e.message;
  } finally { button.disabled=false; $("loginSecond").hidden=true; }
};
$("logout").onclick = async () => {
  try {
    await api("/api/logout", {});
  } finally {
    location.reload();
  }
};
$("setupBack").onclick = () => show(setupSteps[Math.max(0, setupSteps.indexOf(current)-1)]);
$("setupNext").onclick = async () => {
  const index = setupSteps.indexOf(current);
  const issue = setupIssue();
  if (issue) { message(issue,true); return; }
  if (index < setupSteps.length - 1) {
    show(setupSteps[index + 1]);
    window.scrollTo(0, 0);
    return;
  }
  await save(true);
};
$("activate").onclick = () => save(true);
$("saveDraft").onclick = () => save();
$("refresh").onclick = refresh;
for (const button of document.querySelectorAll("[data-update-check]")) {
  button.onclick = async () => {
    const buttons = [...document.querySelectorAll("[data-update-check]")];
    buttons.forEach(b => { b.disabled = true; b.textContent = "Проверяем…"; });
    try {
      const result = await api("/api/update/check", {});
      message(result.updateAvailable
        ? "Доступно обновление (" + result.available.slice(0,8) + "). " + (config.updates?.enabled !== false && config.updates?.autoInstall !== false ? "Автообновление может установить его по расписанию. Ручная проверка установку не запускает." : "Автоматическая установка отключена.")
        : "Установлена актуальная версия.");
      await refresh();
    } catch (error) { message(error.message, true); }
    finally { buttons.forEach(b => { b.disabled = false; b.textContent = "Проверить обновления"; }); }
  };
}
$("runNow").onclick = async () => {
  if (
    !confirm(
      "Опубликовать новые новости первому активному получателю прямо сейчас?",
    )
  )
    return;
  $("runNow").disabled = true;
  try {
    const result = await api("/api/run", {});
    message("Выпуск запущен. Результат появится после завершения.");
    renderPublicationJob(result.job);
  } catch (e) {
    message(e.message, true);
  } finally {
    await refresh();
  }
};
$("openPrices").onclick = () => show("monitoring");
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
function renderRoute() {
  const feeds = config.news_sources || {},
    rss = feeds.rss_feeds?.length || 0,
    tg = feeds.telegram?.enabled ? feeds.telegram.channels?.length || 0 : 0,
    custom = (feeds.custom || []).filter((x) => x.enabled !== false).length,
    apis = ["newsapi", "gnews", "mediastack", "reddit", "mastodon", "google_news","hacker_news","currents"].filter(
      (k) => feeds[k]?.enabled,
    ).length,
    provider =
      config.ai?.provider || "custom",
    model = config[provider]?.model;
  const steps = [
    ["news", "Источники", `${rss} RSS · ${tg} TG · ${custom + apis} API / источников`],
    ["ai", "Обработка ИИ", model || "Выбери модель"],
    [
      "telegram",
      "Доставка",
      `${(config.telegram?.targets || []).filter((t) => t.enabled !== false).length} активных получателей`,
    ],
  ];
  $("connectionSteps").replaceChildren();
  steps.forEach(([id, label, value], i) => {
    const b = node("button", { type: "button", class: "route-step" });
    b.append(
      node("span", {}, "0" + (i + 1)),
      node("strong", {}, label),
      node("span", { class: "route-value" }, value),
    );
    b.onclick = () => show(id);
    $("connectionSteps").append(b);
  });
}
for (const [i, [id, label]] of SECTIONS.entries()) {
  const button = node("button", { type: "button" });
  button.append(
    node(
      "span",
      { class: "nav-index", "aria-hidden": "true" },
      String(i + 1).padStart(2, "0"),
    ),
    node("span", {}, id === "ai" ? "Модели и API" : label),
  );
  button.dataset.section = id;
  button.onclick = () => show(id);
  $("navigation").append(button);
  if (["images","updates","monitoring","web","publication"].includes(id)) button.classList.add("nav-extra");
  const option = node(
    "option",
    { value: id },
    id === "ai" ? "Модели и API" : label,
  );
  $("mobileNavigation").append(option);
}
$("navMore").onclick = () => {
  const expanded=$("navigation").classList.toggle("expanded");
  $("navMore").textContent=expanded?"Меньше настроек":"Другие настройки";
  $("navMore").setAttribute("aria-expanded",String(expanded));
};
$("mobileNavigation").onchange = () => show($("mobileNavigation").value);
loadConfig().catch(() => {});
setInterval(() => {
  if (!$("app").hidden) refresh();
}, 15000);

async function renderAssistant(){
  const root=$("fields"), log=node("div",{class:"assistant-log",role:"log","aria-live":"polite"}), input=node("textarea",{placeholder:"Напишите сообщение…",rows:2,maxlength:3000,"aria-label":"Сообщение"}), send=node("button",{type:"button",class:"assistant-send"},"Отправить");
  const composer=node("div",{class:"assistant-composer"}), chat=node("div",{class:"assistant-chat"});
  const empty=node("div",{class:"assistant-empty"},"Чем могу помочь? Например, попросите изменить расписание или добавить источник новостей.");
  const add=(role,content,metrics)=>{empty.remove();const p=node("div",{class:"assistant-bubble "+(role==="user"?"assistant-user":"assistant-answer")},content);if(metrics){const seconds=(metrics.durationMs/1000).toLocaleString("ru-RU",{maximumFractionDigits:2});const usage=metrics.local?"0 токенов":metrics.cached?"Из кэша · 0 новых токенов":metrics.known?`${Number(metrics.total).toLocaleString("ru-RU")} токенов`:"API не вернул полный расход токенов";p.append(node("div",{class:"assistant-metrics"},seconds+" с · "+usage));}log.append(p);log.scrollTop=log.scrollHeight;};
  send.disabled=true;
  const clear=node("button",{type:"button",class:"secondary"},"Очистить историю");
  clear.disabled=true;
  root.append(clear);
  try {const saved=await api("/api/assistant/history");assistantHistory.splice(0,assistantHistory.length,...saved.history);}
  catch(e){add("assistant",e.message);}
  if(current!=="assistant"||!clear.isConnected)return;
  send.disabled=false;clear.disabled=false;
  clear.onclick=async()=>{if(!confirm("Удалить всю историю переписки?"))return;try{await api("/api/assistant/history/clear",{});assistantHistory.length=0;show("assistant");}catch(e){add("assistant",e.message);}};
  assistantHistory.forEach(x=>add(x.role,x.content,x.metrics));
  if(!assistantHistory.length)log.append(empty);
  composer.append(input,send);chat.append(log,composer);root.append(chat);
  input.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!send.disabled)send.click();}});
  send.onclick=async()=>{
    const message=input.value.trim();if(!message)return;
    if(dirty||saveInFlight){add("assistant","Дождись сохранения настроек.");return;}
    send.disabled=true;clear.disabled=true;send.textContent="Ожидание…";input.value="";add("user",message);
    const waiting=node("div",{class:"assistant-waiting",role:"status"},"Ассистент готовит ответ…");log.append(waiting);log.scrollTop=log.scrollHeight;
    const expected=revision;
    try{
      const result=await api("/api/assistant",{message,history:assistantHistory.slice(-8),revision:expected});
      assistantHistory.push({role:"user",content:message},{role:"assistant",content:result.reply,metrics:result.metrics});

      waiting.remove();add("assistant",result.reply,result.metrics);
      if(result.changes.length){
        const plan=node("div",{class:"assistant-plan"}), apply=node("button",{type:"button"},"Применить"), cancel=node("button",{type:"button",class:"secondary"},"Отменить");
        for(const c of result.changes)plan.append(node("p",{},c.path+": "+JSON.stringify(c.old)+" → "+JSON.stringify(c.value)));
        plan.append(apply,cancel);log.append(plan);
        cancel.onclick=()=>plan.remove();
        apply.onclick=async()=>{
          if(revision!==expected||dirty||saveInFlight){add("assistant","Настройки изменились. Запроси новый план.");return;}
          apply.disabled=true;
          try{
            const next=structuredClone(config);
            for(const c of result.changes){let target=next;const keys=c.path.split(".");for(const k of keys.slice(0,-1))target=target[k];target[keys.at(-1)]=c.value;}
            await api("/api/config",{config:next,revision:expected});
            plan.remove();assistantHistory.push({role:"assistant",content:"Изменения сохранены."});await loadConfig();
          }catch(e){add("assistant",e.message);apply.disabled=false;}
        };
      }
    }catch(e){add("assistant",e.message);}finally{waiting.remove();send.disabled=false;clear.disabled=false;send.textContent="Отправить";}
  };
}
