const fs = require("fs");
const path = require("path");
const { maxMessage } = require("./config");
const { snapshot, changesFor } = require("./tools");

const prompt = fs.readFileSync(path.join(__dirname, "prompt.txt"), "utf8");

const capabilities = [
  "включать и останавливать публикации в Telegram",
  "настраивать расписание, паузы, тихие часы и срочные новости",
  "управлять RSS, Telegram, Reddit, Mastodon, Google News, RSSHub, VK и Hacker News",
  "включать режим сбора только из Telegram-каналов",
  "настраивать темы, страны, перевод, количество и формат новостей",
  "управлять интересностью, важностью, дубликатами и развитием событий",
  "настраивать изображения, эмодзи, источники и редакционный стиль",
];

function localProposal(config, message) {
  const text = message.trim().toLowerCase();
  if (/^(что ты умеешь|что умеешь|какие у тебя возможности|что ты можешь|помощь|привет|здравствуй|здравствуйте)[?! .]*$/iu.test(text)) {
    return {
      reply: "Могу " + capabilities.join("; ") + ". Любое изменение сначала покажу отдельным планом — применить его можно только после подтверждения.",
      changes: [],
      metrics: {durationMs:0,total:0,known:true,local:true},
    };
  }
  const publishing = /(?:публикац|постинг|публиковать|отправлять новости)/iu.test(text);
  if (publishing && /(?:telegram|телеграм|тгк|канал|личк|лс)/iu.test(text)) {
    const disabled = /(?:выключ|отключ|останов|приостанов|запрет)/iu.test(text);
    const enabled = /(?:включ|запуст|начал|разреш)/iu.test(text);
    if (disabled || enabled) {
      const value = !disabled;
      return {
        reply: value
          ? "Предлагаю включить отправку новостей в настроенные Telegram-каналы и чаты."
          : "Предлагаю остановить отправку новостей в Telegram. Каналы и остальные настройки сохранятся.",
        changes: changesFor(config,[{path:"telegram.posting_enabled",value}]),
        metrics: {durationMs:0,total:0,known:true,local:true},
      };
    }
  }
  return null;
}

async function propose(config, llm, message, history = []) {
  if (typeof message !== "string" || !message.trim() || message.length > maxMessage) {
    throw new Error("Введите сообщение до 6000 символов");
  }
  const local = localProposal(config,message);
  if (local) return local;
  if (!llm) throw new Error("Сначала подключи модель ИИ");
  const recent = Array.isArray(history)
    ? history.slice(-8).filter(item => ["user","assistant"].includes(item?.role) && typeof item.content === "string")
      .map(item => ({role:item.role,content:item.content.slice(0,1200)}))
    : [];
  const state = snapshot(config);
  const { value: raw, metrics } = await llm.chatDetailed([
    {role:"system",content:prompt + "\n\nТекущие разрешённые настройки:\n" + JSON.stringify(state)},
    ...recent,
    {role:"user",content:message},
  ],{maxOutputTokens:4096});
  let result;
  try {
    result = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));
  } catch {
    throw new Error("Модель вернула ответ в неверном формате. Попробуй сформулировать запрос короче.");
  }
  return {
    reply:String(result.reply || "").slice(0,12000),
    changes:changesFor(config,result.changes),
    metrics,
  };
}

module.exports = { propose };
