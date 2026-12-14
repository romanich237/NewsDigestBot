# NewsDigestBot

Telegram-бот для автоматического сбора новостей, обработки через собственный API модели ИИ и публикации в каналы и группы.

## Возможности

- RSS, NewsAPI, GNews, Mediastack и пользовательские источники.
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

## Команды

- `npm run configure` — настройка.
- `npm run validate` — проверка настроек.
- `npm run now` — публикация выпуска.
- `npm run update:check` — проверка обновлений.
- `npm start` — запуск.

Требуется Node.js 20.19 или новее.
