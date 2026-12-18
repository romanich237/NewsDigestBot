const { escapeHtml } = require("../utils");
const names = {hacker_news:"Hacker News",currents:"Currents API",custom:"Свой API",openai:"ChatGPT (OpenAI)",gemini:"Google Gemini",backup_ai:"Резервная модель ИИ",newsapi:"NewsAPI",gnews:"GNews",mediastack:"Mediastack",telegram:"Telegram",rss:"RSS-ленты",reddit:"Reddit",mastodon:"Mastodon",mastodon_api:"Mastodon API",google_news:"Google Новости",unsplash:"Unsplash",vk:"ВКонтакте"};
const name = service => names[service] || service;
const number = value => Number(value || 0).toLocaleString("ru-RU");
const money = value => Number(value || 0).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:8});
function statistics(config, tracker) {
  const services = tracker.month().map(row => {
    const ai = ["custom","openai","gemini","backup_ai"].includes(row.service);
    const rate = config.monitoring?.[row.service] || {};
    const priced = ai && (Number(rate.usd_per_million_tokens)>0 || Number(rate.input_usd_per_million)>0 || Number(rate.output_usd_per_million)>0);
    return {...row,name:name(row.service),ai,priced};
  });
  const budget = tracker.budgetStatus();
  const quotas = Object.entries(config.monitoring?.free_limits || {}).map(([service,limit]) => ({
    name:name(service),period:limit.period,note:limit.note||"",limit:Number(limit.requests)||0,used:tracker.quotaUsage(service,limit.period)
  }));
  const totals = services.reduce((out,s) => {
    out.requests += Number(s.requests)||0;
    out.tokens += Number(s.total_tokens)||0;
    out.usd += Number(s.estimated_usd)||0;
    out.rub += Number(s.estimated_rub)||0;
    return out;
  },{requests:0,tokens:0,usd:0,rub:0});
  return {services,budget,quotas,totals,history:tracker.daily(30),unpriced:services.some(s=>s.ai&&!s.priced)};
}
function report(config,tracker) {
  const s=statistics(config,tracker);
  const lines=["<b>📊 Статистика API</b>","<i>Последние 30 дней</i>","", "Запросов: "+number(s.totals.requests),"Токенов: "+number(s.totals.tokens),"Расчётные расходы: "+(s.unpriced?"неполные данные · ":"")+"$"+money(s.totals.usd)+" / "+money(s.totals.rub)+" ₽"];
  for(const row of s.services) {
    lines.push("", "<b>"+escapeHtml(row.name)+"</b>", "Запросов: <b>"+number(row.requests)+"</b>");
    if(row.ai) lines.push("Входящие токены: "+number(row.prompt_tokens),"Исходящие токены: "+number(row.completion_tokens),row.priced?"Расходы: $"+money(row.estimated_usd)+" / "+money(row.estimated_rub)+" ₽":"Стоимость не настроена");
  }
  lines.push("","<b>💳 Бюджет ИИ (UTC)</b>","Сегодня: $"+money(s.budget.day)+" / "+(s.budget.dayLimit?"$"+money(s.budget.dayLimit):"без лимита"),"В этом месяце: $"+money(s.budget.month)+" / "+(s.budget.monthLimit?"$"+money(s.budget.monthLimit):"без лимита"));
  if(s.quotas.length) lines.push("","<b>📊 Лимиты источников</b>");
  for(const q of s.quotas) lines.push(escapeHtml(q.name)+": "+(q.used===null?"нет данных":number(q.used))+" / "+(q.limit?number(q.limit):"—")+" ("+({day:"сутки",month:"месяц",provider:"по тарифу"}[q.period]||"по тарифу")+")");
  lines.push("","Расходы рассчитаны по заданным тарифам. Это не баланс API. Нулевые расходы не означают бесплатный доступ.");
  return lines.join("\n");
}
module.exports=report;
module.exports.statistics=statistics;
