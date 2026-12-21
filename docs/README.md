# Документация NewsDigestBot

[Описание проекта](../README.md)

## Установка

Команда установки находится в [README.md](../README.md#-быстрый-запуск).

## Настройки

Конфигурация находится в `.env` (права 600). При первом запуске старые настройки автоматически переносятся из прежнего JSON-файла, если `.env` отсутствует. Исходный файл сохраняется для восстановления. Проверь URL, ключ и модель после перехода.

Основные параметры изменяй через веб-панель. `.env` — внутреннее хранилище настроек. Не публикуй его и резервные копии.

## Telegram-каналы

В веб-панели открой «Источники новостей» → «Telegram-каналы», включи источник и добавь публичные каналы. Можно указать имя, @имя или https://t.me/s/имя.


Бот проверяет каналы при каждом сборе новостей по общему расписанию, использует текст, дату и ссылку на пост. Работают общий фильтр, ограничение возраста и исключение повторов. Закрытые каналы, посты без текста и скачивание вложений не поддерживаются. При недоступности одного канала остальные источники продолжают работать. Учитывай права авторов и проверяй достоверность новостей.

## Reddit, Mastodon и Google News

Включи нужный источник в веб-панели. Reddit использует RSS сообществ, Mastodon — RSS аккаунтов и хештегов, Google News — неофициальный поисковый RSS. Запросы выполняются по общему расписанию. Доступность публичных RSS зависит от площадки; закрытые источники не поддерживаются.


Лимит применяется к тексту сообщения (в том числе дайджеста) после генерации и добавления источника и подписи. 0 отключает дополнительный лимит. При превышении текст сокращается с сохранением HTML-разметки; слишком длинный дайджест отправляется отдельными новостями. При крайне малом лимите сократи подпись.

## Интервал между постами

В настройках расписания можно независимо задать паузу между публикациями в одном чате. 0/0 отключает паузу, 5/5 — ровно пять минут, 1/5 — случайно от одной до пяти минут, 60/120 — от одного до двух часов.


Доступно в веб-панели и в Telegram-боте. Время следующей публикации сохраняется в SQLite после отправки. Расписание сбора новостей остаётся отдельным. Дайджест считается одной публикацией, если не разбит на отдельные сообщения. При обновлении незавершённый выпуск прерывается, уже отправленные новости сохраняются в истории.

## Резервная модель ИИ

В веб-панели в разделе «Искусственный интеллект» включи резервную модель и укажи её URL, ключ и название. При сетевой ошибке, ошибке API, пустом или незавершённом ответе основной модели бот повторяет запрос через резервную. Каждый новый запрос снова начинается с основной модели. Резервная модель по умолчанию отключена.


## Расходы ИИ, перевод и тихие часы

В панели «Цены и лимиты» задай дневной и месячный бюджет в USD. В источниках включи получение полного текста, в настройках дайджеста — перевод на русский, в расписании — тихие часы и их начало и конец.


Лимиты учитывают оценочную стоимость по заданным тарифам обеих моделей, сутки и месяц по UTC. Ноль отключает лимит. Перед запросом проверяется консервативная оценка токенов; это не гарантия фактического счёта провайдера. Полный текст извлекается только из доступных публичных HTTPS-страниц, при ошибке остаётся RSS-описание. Для передачи более длинных статей ИИ увеличь лимит входного текста в панели. Перевод использует общий лимит вызовов ИИ; непереведённые иностранные материалы пропускаются. Тихие часы используют часовой пояс расписания и задерживают отправку до окончания периода.

## Команды

- `npm run configure` — настройка.
- `npm run validate` — проверка настроек.
- `npm run now` — публикация выпуска.
- `npm run update:check` — проверка обновлений.
- `npm start` — запуск.

Требуется Node.js 20.19 или новее.

## Обслуживание

Кэш текста статей хранится до 7 дней, ошибки — 15 минут. Не более двух загрузок одновременно, HTML ограничен 1 МБ. SQLite очищает кэш и историю автоматически; статистика API хранится 365 дней, события 90 дней. Панель ограничивает частоту запросов и попыток входа. Для внешнего доступа используй HTTPS через Nginx.

## Двухфакторный вход

После настройки работающего бота и Telegram ID администраторов включи двухфакторную авторизацию в настройках панели, если параметр доступен, либо через локальную аварийную настройку `WEB__TELEGRAM_2FA='true'` с перезапуском сервиса. После пароля открой одноразовую ссылку, сверь код и подтверди вход в личном чате. Ссылка действует 5 минут, сессия выдаётся только исходному браузеру. При недоступности Telegram вход закрыт; восстановление через локальное изменение `.env` и перезапуск. По умолчанию 2FA отключена для совместимости и первоначальной настройки.

## Редакционные настройки

В разделе дайджеста можно задать приоритет и чёрный список источников (домены или точные названия), дополнительные инструкции ИИ, объединение похожих заголовков и минимальное число разных источников. Совпадение не доказывает достоверность и не исключает перепечатки. Оригинальные изображения берутся из метаданных публичных статей; включай только при наличии права на публикацию. Уведомления о входах отправляются администраторам, подозрительные попытки ограничены одним уведомлением в минуту.

## Mastodon API

В источниках включи Mastodon API. Укажи сервер, тип ленты (home, list, tag, public, local), при необходимости пользовательский токен, ID списка или хэштег. Резервный режим запрашивает ленту при недостатке свежих кандидатов до удаления дубликатов. Только публичные оригинальные публикации.

## Социальные сети

В разделе «Социальные сети» включи VK (положительный ID сообщества и токен с правом wall.post) или Mastodon (сервер HTTPS, токен write:statuses, видимость, лимит символов). Для Mastodon доступны автоматические хэштеги (1–5). Публикуется текст со ссылкой на источник, без отдельной загрузки фото. Очередь хранится в SQLite, повтор при следующем выпуске. При смене токена старые записи очереди не переносятся.

## Все параметры .env

Ниже приведены значения по умолчанию из `src/services/default_config.js` и дополнительные параметры из `prepareConfig`. Это справочник, а не файл с реальными ключами. Установщик и веб-панель сохраняют рабочие значения автоматически. Все строки записываются как JSON в одинарных кавычках; пустые строки и `YOUR_…` — заглушки. Не публикуй рабочий `.env`.

```dotenv
# telegram
TELEGRAM__BOT_TOKEN='"YOUR_BOT_TOKEN"'
TELEGRAM__ALLOWED_USER_IDS='[]'
TELEGRAM__TARGETS='[]'
TELEGRAM__PARSE_MODE='"HTML"'
TELEGRAM__DISABLE_WEB_PAGE_PREVIEW='false'
TELEGRAM__FOOTER_TEXT='""'

# news_sources
NEWS_SOURCES__RSS_FEEDS='["https://rssexport.rbc.ru/rbcnews/news/30/full.rss","https://habr.com/ru/rss/all/all/?fl=ru","https://tass.ru/rss/v2.xml","https://ria.ru/export/rss2/index.xml","https://www.kommersant.ru/rss/main.xml"]'
NEWS_SOURCES__NEWSAPI__ENABLED='false'
NEWS_SOURCES__NEWSAPI__API_KEY='"YOUR_NEWSAPI_KEY"'
NEWS_SOURCES__NEWSAPI__CATEGORIES='["technology","science"]'
NEWS_SOURCES__NEWSAPI__LANGUAGE='"ru"'
NEWS_SOURCES__NEWSAPI__PAGE_SIZE='30'
NEWS_SOURCES__NEWSAPI__COUNTRY='"ru"'
NEWS_SOURCES__GNEWS__ENABLED='false'
NEWS_SOURCES__GNEWS__API_KEY='"YOUR_GNEWS_KEY"'
NEWS_SOURCES__GNEWS__CATEGORIES='["technology","science"]'
NEWS_SOURCES__GNEWS__LANGUAGE='"ru"'
NEWS_SOURCES__GNEWS__PAGE_SIZE='10'
NEWS_SOURCES__GNEWS__COUNTRY='"ru"'
NEWS_SOURCES__MEDIASTACK__ENABLED='false'
NEWS_SOURCES__MEDIASTACK__API_KEY='"YOUR_MEDIASTACK_KEY"'
NEWS_SOURCES__MEDIASTACK__CATEGORIES='["technology","science"]'
NEWS_SOURCES__MEDIASTACK__LANGUAGE='"ru"'
NEWS_SOURCES__MEDIASTACK__PAGE_SIZE='30'
NEWS_SOURCES__CUSTOM='[]'
NEWS_SOURCES__TELEGRAM__ENABLED='false'
NEWS_SOURCES__TELEGRAM__CHANNELS='[]'
NEWS_SOURCES__TELEGRAM__MAX_POSTS='20'
NEWS_SOURCES__TELEGRAM__TIMEOUT_MS='15000'
NEWS_SOURCES__REDDIT__ENABLED='false'
NEWS_SOURCES__REDDIT__SUBREDDITS='[]'
NEWS_SOURCES__REDDIT__LIMIT='20'
NEWS_SOURCES__MASTODON__ENABLED='false'
NEWS_SOURCES__MASTODON__FEEDS='[]'
NEWS_SOURCES__MASTODON__LIMIT='20'
NEWS_SOURCES__GOOGLE_NEWS__ENABLED='false'
NEWS_SOURCES__GOOGLE_NEWS__QUERIES='[]'
NEWS_SOURCES__GOOGLE_NEWS__LANGUAGE='"ru"'
NEWS_SOURCES__GOOGLE_NEWS__COUNTRY='"RU"'
NEWS_SOURCES__GOOGLE_NEWS__LIMIT='20'
NEWS_SOURCES__FULLTEXT__ENABLED='false'
NEWS_SOURCES__FULLTEXT__MAX_ARTICLES='20'
NEWS_SOURCES__FULLTEXT__MAX_CHARS='12000'
NEWS_SOURCES__FULLTEXT__TIMEOUT_MS='10000'
NEWS_SOURCES__MASTODON_API__ENABLED='false'
NEWS_SOURCES__MASTODON_API__SERVER='"https://mastodon.social"'
NEWS_SOURCES__MASTODON_API__TOKEN='""'
NEWS_SOURCES__MASTODON_API__TIMELINE='"home"'
NEWS_SOURCES__MASTODON_API__LIST_ID='""'
NEWS_SOURCES__MASTODON_API__HASHTAG='"news"'
NEWS_SOURCES__MASTODON_API__LIMIT='20'
NEWS_SOURCES__MASTODON_API__FALLBACK_ONLY='true'

# digest
TELEGRAM__MAX_POST_CHARS='4096'
DIGEST__ITEMS_COUNT='6'
DIGEST__RUSSIA_FOCUSED='5'
DIGEST__INTERNATIONAL='1'
DIGEST__KEYWORDS='["Россия","РФ","Роскомнадзор","РКН","VPN","Telegram","телеграм","технологии","IT","интернет","кибербезопасность"]'
DIGEST__EXCLUDE_KEYWORDS='["спорт","шоу-бизнес","знаменитости"]'
DIGEST__LOOKBACK_HOURS='48'
DIGEST__MAX_CANDIDATES_FOR_LLM='20'
DIGEST__DEDUP_SIMILARITY='0.86'
DIGEST__MEMORY_DAYS='30'
DIGEST__MAX_LLM_CALLS_PER_RUN='8'
DIGEST__MAX_INPUT_CHARS_PER_ITEM='2200'
DIGEST__INLINE_URL='true'
DIGEST__SHOW_SOURCE='true'
DIGEST__MODE='"single"'
DIGEST__TRANSLATE_TO_RUSSIAN='false'
DIGEST__VERIFY_SOURCES='false'
DIGEST__MIN_SOURCES='2'
DIGEST__MERGE_NEWS='false'
DIGEST__MERGE_SIMILARITY='0.75'
DIGEST__SOURCE_PRIORITY='[]'
DIGEST__SOURCE_BLACKLIST='[]'
DIGEST__EDITOR_PROMPT='""'

# images
IMAGES__ENABLED='false'
IMAGES__PROVIDER='"unsplash"'
IMAGES__ACCESS_KEY='"YOUR_UNSPLASH_ACCESS_KEY"'
IMAGES__ORIENTATION='"landscape"'
IMAGES__PER_POST='true'
IMAGES__ORIGINAL_IMAGES='false'

# network
NETWORK__PUBLIC_PROXY_FALLBACK__ENABLED='true'
NETWORK__PUBLIC_PROXY_FALLBACK__FILE='"data/proxies/socks5.txt"'
NETWORK__PUBLIC_PROXY_FALLBACK__TIMEOUT_MS='12000'

# schedule
SCHEDULE__CRON='"0 * * * *"'
SCHEDULE__TIMEZONE='"Europe/Moscow"'
SCHEDULE__INTERVAL_MIN_MINUTES='30'
SCHEDULE__INTERVAL_MAX_MINUTES='60'
SCHEDULE__POST_INTERVAL_MIN_MINUTES='0'
SCHEDULE__POST_INTERVAL_MAX_MINUTES='0'
SCHEDULE__QUIET_ENABLED='false'
SCHEDULE__QUIET_START='"23:00"'
SCHEDULE__QUIET_END='"08:00"'

# monitoring
MONITORING__CURRENCY__USD_RUB='90'
MONITORING__FREE_LIMITS__NEWSAPI__REQUESTS='100'
MONITORING__FREE_LIMITS__NEWSAPI__PERIOD='"day"'
MONITORING__FREE_LIMITS__NEWSAPI__URL='"https://newsapi.org/pricing"'
MONITORING__FREE_LIMITS__NEWSAPI__NOTE='"Developer: 100 requests/day; development/testing only"'
MONITORING__FREE_LIMITS__NEWSAPI__API_KEY='"YOUR_NEWSAPI_KEY"'
MONITORING__FREE_LIMITS__GNEWS__REQUESTS='100'
MONITORING__FREE_LIMITS__GNEWS__PERIOD='"day"'
MONITORING__FREE_LIMITS__GNEWS__URL='"https://gnews.io/pricing"'
MONITORING__FREE_LIMITS__GNEWS__NOTE='"Free: 100 requests/day; development/testing only"'
MONITORING__FREE_LIMITS__GNEWS__API_KEY='"YOUR_GNEWS_KEY"'
MONITORING__FREE_LIMITS__MEDIASTACK__REQUESTS='100'
MONITORING__FREE_LIMITS__MEDIASTACK__PERIOD='"month"'
MONITORING__FREE_LIMITS__MEDIASTACK__URL='"https://mediastack.com/pricing"'
MONITORING__FREE_LIMITS__MEDIASTACK__NOTE='"Free: 100 calls/month"'
MONITORING__FREE_LIMITS__MEDIASTACK__API_KEY='"YOUR_MEDIASTACK_KEY"'
MONITORING__CUSTOM__INPUT_USD_PER_MILLION='null'
MONITORING__CUSTOM__OUTPUT_USD_PER_MILLION='null'
MONITORING__CUSTOM__USD_PER_MILLION_TOKENS='null'
MONITORING__BACKUP_AI__INPUT_USD_PER_MILLION='null'
MONITORING__BACKUP_AI__OUTPUT_USD_PER_MILLION='null'
MONITORING__BACKUP_AI__USD_PER_MILLION_TOKENS='null'
MONITORING__DAILY_AI_USD='0'
MONITORING__MONTHLY_AI_USD='0'

# web
WEB__ENABLED='false'
WEB__PORT='3000'
WEB__HOST='"0.0.0.0"'
WEB__DOMAIN='""'
WEB__PASSWORD='"CHANGE_ME_ADMIN_PASSWORD"'
WEB__AUTO_SSL='true'
WEB__SSL_EMAIL='""'
WEB__RANDOM_PORT='true'
WEB__TELEGRAM_2FA='false'
WEB__LOGIN_NOTIFICATIONS='true'

# ai
AI__PROVIDER='"custom"'
AI__FORMAT='"rich_html"'

# updates
UPDATES__ENABLED='true'
UPDATES__AUTOINSTALL='true'
UPDATES__INTERVALSECONDS='60'
UPDATES__REPOSITORY='"romanich237/NewsDigestBot"'
UPDATES__BRANCH='"main"'

# custom
CUSTOM__ENABLED='true'
CUSTOM__BASE_URL='"https://api.example.com/v1"'
CUSTOM__API_KEY='"YOUR_CUSTOM_API_KEY"'
CUSTOM__MODEL='"YOUR_CUSTOM_MODEL"'
CUSTOM__TIMEOUT_MS='90000'
CUSTOM__MAX_OUTPUT_TOKENS='8192'
CUSTOM__TOKEN_PARAMETER='"max_tokens"'
CUSTOM__TEMPERATURE='null'

# backup_ai
BACKUP_AI__ENABLED='false'
BACKUP_AI__BASE_URL='""'
BACKUP_AI__API_KEY='""'
BACKUP_AI__MODEL='""'
BACKUP_AI__TIMEOUT_MS='60000'
BACKUP_AI__MAX_OUTPUT_TOKENS='8192'
BACKUP_AI__TOKEN_PARAMETER='"max_tokens"'
BACKUP_AI__TEMPERATURE='null'

# setup
SETUP__COMPLETED='false'

# publication
PUBLICATION__VK__ENABLED='false'
PUBLICATION__VK__GROUP_ID='""'
PUBLICATION__VK__TOKEN='""'
PUBLICATION__VK__MAX_CHARS='4096'
PUBLICATION__MASTODON__ENABLED='false'
PUBLICATION__MASTODON__SERVER='"https://mastodon.social"'
PUBLICATION__MASTODON__TOKEN='""'
PUBLICATION__MASTODON__VISIBILITY='"public"'
PUBLICATION__MASTODON__MAX_CHARS='500'
PUBLICATION__MASTODON__AUTO_HASHTAGS='true'
PUBLICATION__MASTODON__HASHTAG_COUNT='3'
```

### Лимиты публикаций

Telegram — `TELEGRAM__MAX_POST_CHARS` (100–4096), ВКонтакте — `PUBLICATION__VK__MAX_CHARS` (100–4096), Mastodon — `PUBLICATION__MASTODON__MAX_CHARS` (100–10000, с учётом ограничения сервера). Лимиты независимы; старый общий лимит переносится в Telegram.

### Готовые модели ИИ

`AI__PROVIDER` — custom, openai или gemini. Для официальных API укажи `OPENAI__API_KEY` / `GEMINI__API_KEY` и соответствующий `MODEL`. `AI__WEB_SEARCH` включает дополнительный поиск при недостатке новостей. Поиск может иметь отдельную плату; при включённом бюджете он отключается. Принимаются только ссылки из метаданных поискового инструмента.

### Hacker News и Currents API

`NEWS_SOURCES__HACKER_NEWS__ENABLED` включает Hacker News, ключ не нужен. `NEWS_SOURCES__CURRENTS__ENABLED` и `NEWS_SOURCES__CURRENTS__API_KEY` подключают Currents API. Максимум 250 локальных запросов в сутки (UTC), включая попытки с ошибкой.


## Консольный менеджер

Файл `manager.sh` находится в корне репозитория. Запускай его от root: `sudo bash manager.sh`.

Менеджер работает с существующей установкой в `/opt/news-digest-bot` и systemd-службой `news-digest-bot`. Он не запускает установщик, не редактирует `.env`, не меняет домен, SSL, Nginx или пароль веб-панели.

Возможности: проверка и установка коммита ветки main; безопасный перезапуск, запуск и остановка systemd-службы; просмотр статуса и журнала; диагностика CPU, RAM, диска, Node.js и Nginx; резервная копия `.env`, `config.json`, каталога `data` и файлов баз данных; откат последнего успешного обновления при наличии сохранённой копии кода и зависимостей.

Для короткого запуска выполни `sudo bash manager.sh --install-command`, затем запускай `newsdigest-manager`.
