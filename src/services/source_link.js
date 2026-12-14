const cheerio = require("cheerio");
const { escapeHtml, validHttpUrl } = require("../utils");

function removeAttribution(text, source) {
  let value = String(text || "");
  value = value.replace(/^\s*(?:\[\s*)?(?:ваш комментарий|ваше мнение|место для комментария|комментарий редакции|добавьте комментарий)(?:\s*[:.…!]+)?(?:\s*\])?\s*$/gimu, "");
  value = value.replace(/^\s*Источник\s*:[^\n]*(?:\n|$)/gimu, "");
  if (source && String(source).trim().length >= 2) {
    const name = String(source).trim().replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    value = value.replace(new RegExp("(?:,\\s*|\\s+)(?:сообщает|сообщило|сообщили|пишет|переда[её]т|уточняет|отмечает)\\s+(?:«|\")?" + name + "(?:»|\")?(?=\\s*[.!?]|\\s*$)", "giu"), "");
  }
  return value.trim();
}
function isTelegramUrl(value) {
  try {
    const url = new URL(value);
    return ["http:","https:"].includes(url.protocol) &&
      ["t.me","telegram.me","telegram.dog","www.t.me","www.telegram.me","www.telegram.dog"].includes(url.hostname.toLowerCase());
  } catch { return false; }
}
function isTelegramSource(item) {
  return item?.sourceType === "telegram" || isTelegramUrl(item?.url);
}
function stripTelegramSourceText(text) {
  return String(text || "").replace(/(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>"'\])]+/giu,"").replace(/[ \t]+([,.!?])/g,"$1").trim();
}
function cleanBody(html, source, url, hideTelegram = false) {
  const $ = cheerio.load(html, {}, false);
  $("a").each((_, el) => {
    const href = $(el).attr("href");
    if (href === url || (hideTelegram && isTelegramUrl(href))) $(el).replaceWith($(el).contents());
  });
  $("p,div,footer,aside").each((_, el) => {
    if (/^\s*Источник\s*:/iu.test($(el).text()) || !removeAttribution($(el).text(),source)) $(el).remove();
  });
  function walk(el) {
    for (const child of [...(el.children || [])]) {
      if (child.type === "text") {
        const raw = child.data;
        const cleaned = hideTelegram ? stripTelegramSourceText(removeAttribution(raw, source)) : removeAttribution(raw, source);
        if (cleaned !== raw.trim()) child.data = (raw.match(/^\s*/u)?.[0] || "") + cleaned + (raw.match(/\s*$/u)?.[0] || "");
      } else walk(child);
    }
  }
  walk($.root()[0]);
  return $.html().trim();
}
function anchorWord(title, suggested) {
  const words = String(title).match(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu) || [];
  if (suggested && words.includes(suggested)) return suggested;
  return words.find(w => /(?:или|али|яли|ели|ыло|ила|ала|яло|ил|ал|ял|ено|аны|илися|ется|ются|ится|ятся|ует|уют|ает|ают|ит|ят|ет|ут|ют)$/iu.test(w) && !/^(?:компании|новости|события|бюджет|интернет|президент|проект)$/iu.test(w))
    || words.find(w => w.length >= 5) || words[0] || "";
}
function linkedTitle(title, url, suggested, enabled = true) {
  const text = String(title || "");
  if (!enabled || !validHttpUrl(url)) return escapeHtml(text);
  const word = anchorWord(text, suggested);
  if (!word) return escapeHtml(text);
  const offset = text.indexOf(word);
  return escapeHtml(text.slice(0,offset)) + '<a href="' + escapeHtml(url) + '">' + escapeHtml(word) + '</a>' + escapeHtml(text.slice(offset+word.length));
}
function linkBody(html, title, url, suggested, enabled = true) {
  const $ = cheerio.load(html, {}, false);
  const normalize = value => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const first = $.root().contents().toArray().find(node => node.type !== "comment" && (node.type !== "text" || node.data.trim()));
  let headline = title;
  if (first && /^h[1-6]$/.test(first.name || "")) {
    // Prefer the actual editorial headline rather than prepend a second one.
    headline = $(first).text().trim() || title;
    $(first).remove();
  } else if (first && ["b","strong","p","div"].includes(first.name)) {
    const value = $(first).text().trim();
    const boldOnly = ["b","strong"].includes(first.name) || ($(first).children("b,strong").length === 1 && normalize($(first).children("b,strong").text()) === normalize(value));
    if (normalize(value) === normalize(title) || (boldOnly && value.length <= 220 && !/[.!?]$/.test(value))) {
      headline = value || title;
      $(first).remove();
    }
  } else if (first?.type === "text") {
    const lines = first.data.split("\n");
    if (normalize(lines[0]) === normalize(title)) first.data = lines.slice(1).join("\n").trimStart();
  }
  // Remove another leading exact duplicate if the model supplied one.
  for (const node of $.root().contents().toArray()) {
    if (node.type === "text" && !node.data.trim()) continue;
    if (["b","strong","p","div","h1","h2","h3","h4","h5","h6"].includes(node.name) && [normalize(headline),normalize(title)].includes(normalize($(node).text()))) $(node).remove();
    else break;
  }
  const body = $.html().trim().replace(/^(?:<br\s*\/?>(?:\s|\n)*)+/i,"");
  return '<b>'+linkedTitle(headline,url,suggested,enabled)+'</b>'+(body?'\n\n'+body:'');
}
module.exports = {removeAttribution,cleanBody,linkedTitle,linkBody,isTelegramSource,stripTelegramSourceText};
