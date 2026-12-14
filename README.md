# NewsDigestBot

Telegram-бот для автоматического сбора новостей, обработки через собственный API модели ИИ и публикации в каналы и группы.

## Возможности

- RSS, публичные Telegram-каналы, NewsAPI, GNews, Mediastack и пользовательские источники.
- OpenAI-совместимый API с произвольным URL, ключом и моделью.
- HTML и Rich HTML, изображения Unsplash, фильтрация и исключение повторов.
- Расписание, веб-панель, статистика API и автообновление.

## Установка на Linux

```bash
git clone https://github.com/romanich237/NewsDigestBot.git
cd NewsDigestBot
sudo bash deploy/install.sh
```

Установщик предложит настройку через браузер или терминал.

## Настройки

Конфигурация находится в `.env` (права 600). При первом запуске старые настройки автоматически переносятся из прежнего JSON-файла, если `.env` отсутствует. Исходный файл сохраняется для восстановления. Проверь URL, ключ и модель после перехода.

Для ручной настройки:

```bash
cp -n .env.example .env
chmod 600 .env
npm install
npm run configure
npm run validate
npm start
```

Значения в файле записаны в формате JSON внутри одинарных кавычек, вложенные имена разделены двойным подчёркиванием:

```dotenv
CUSTOM__BASE_URL='"https://api.example.com/v1"'
CUSTOM__API_KEY='"YOUR_CUSTOM_API_KEY"'
CUSTOM__MODEL='"YOUR_CUSTOM_MODEL"'
CUSTOM__MAX_OUTPUT_TOKENS='8192'
CUSTOM__TOKEN_PARAMETER='"max_tokens"'
CUSTOM__TEMPERATURE='null'
```

Веб-панель и терминальный мастер сохраняют параметры в тот же файл. Не публикуй `.env` и резервные копии.

## Telegram-каналы

В веб-панели открой «Источники новостей» → «Telegram-каналы», включи источник и добавь публичные каналы. Можно указать имя, @имя или https://t.me/s/имя.

Или добавь настройки в .env:

```dotenv
NEWS_SOURCES__TELEGRAM__ENABLED='true'
NEWS_SOURCES__TELEGRAM__CHANNELS='["@channel1","https://t.me/s/channel2"]'
NEWS_SOURCES__TELEGRAM__MAX_POSTS='20'
NEWS_SOURCES__TELEGRAM__TIMEOUT_MS='15000'
```

Бот проверяет каналы при каждом сборе новостей по общему расписанию, использует текст, дату и ссылку на пост. Работают общий фильтр, ограничение возраста и исключение повторов. Закрытые каналы, посты без текста и скачивание вложений не поддерживаются. При недоступности одного канала остальные источники продолжают работать. Учитывай права авторов и проверяй достоверность новостей.

## Reddit, Mastodon и Google News

Включи нужный источник в веб-панели или в .env. Reddit использует RSS сообществ, Mastodon — RSS аккаунтов и хештегов, Google News — неофициальный поисковый RSS. Запросы выполняются по общему расписанию. Доступность публичных RSS зависит от площадки; закрытые источники не поддерживаются.

```dotenv
NEWS_SOURCES__REDDIT__ENABLED='true'
NEWS_SOURCES__REDDIT__SUBREDDITS='["technology","r/programming"]'
NEWS_SOURCES__MASTODON__ENABLED='true'
NEWS_SOURCES__MASTODON__FEEDS='["https://mastodon.social/tags/technology"]'
NEWS_SOURCES__GOOGLE_NEWS__ENABLED='true'
NEWS_SOURCES__GOOGLE_NEWS__QUERIES='["кибербезопасность","нейросети"]'
DIGEST__MAX_POST_CHARS='1000'
```

Лимит применяется к тексту сообщения (в том числе дайджеста) после генерации и добавления источника и подписи. 0 отключает дополнительный лимит. При превышении текст сокращается с сохранением HTML-разметки; слишком длинный дайджест отправляется отдельными новостями. При крайне малом лимите сократи подпись.

## Команды

- `npm run configure` — настройка.
- `npm run validate` — проверка настроек.
- `npm run now` — публикация выпуска.
- `npm run update:check` — проверка обновлений.
- `npm start` — запуск.

Требуется Node.js 20.19 или новее.
