const cheerio = require("cheerio");
const { escapeHtml, validHttpUrl } = require("../utils");

function removeAttribution(text, source) {
  let value = String(text || "");
  value = value.replace(/^\s*Источник\s*:[^\n]*(?:\n|$)/gimu, "");
  if (source && String(source).trim().length >= 2) {
    const name = String(source).trim().replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    value = value.replace(new RegExp("(?:,\\s*|\\s+)(?:сообщает|сообщило|сообщили|пишет|переда[её]т|уточняет|отмечает)\\s+(?:«|\")?" + name + "(?:»|\")?(?=\\s*[.!?]|\\s*$)", "giu"), "");
  }
  return value.trim();
}
function cleanBody(html, source, url) {
  const $ = cheerio.load(html, {}, false);
  $("a").each((_, el) => {
    if ($(el).attr("href") === url) $(el).replaceWith($(el).contents());
  });
  $("p,div,footer,aside").each((_, el) => {
    if (/^\s*Источник\s*:/iu.test($(el).text())) $(el).remove();
  });
  function walk(el) {
    for (const child of [...(el.children || [])]) {
      if (child.type === "text") {
        const raw = child.data;
        const cleaned = removeAttribution(raw, source);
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
  if (!enabled || !validHttpUrl(url)) return $.html();
  const word = anchorWord(title, suggested);
  let inserted = false;
  function walk(el) {
    if (inserted || ["a","code","pre","tg-emoji"].includes(el.name)) return;
    for (const child of [...(el.children || [])]) {
      if (inserted) break;
      if (child.type === "text" && word) {
        const tokens = [...child.data.matchAll(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu)];
        const token = tokens.find(t=>t[0]===word);
        if (token) {
          const offset=token.index;
          $(child).replaceWith(escapeHtml(child.data.slice(0,offset))+'<a href="'+escapeHtml(url)+'">'+escapeHtml(word)+'</a>'+escapeHtml(child.data.slice(offset+word.length)));
          inserted=true;
        }
      } else walk(child);
    }
  }
  walk($.root()[0]);
  return inserted ? $.html() : '<b>'+linkedTitle(title,url,suggested,true)+'</b>\n\n'+$.html();
}
module.exports = {removeAttribution,cleanBody,linkedTitle,linkBody};
