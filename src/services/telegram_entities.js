const { escapeHtml } = require("../utils");

function emojiHtml(text, entities = []) {
  const source = String(text || "");
  const emojis = entities.filter(e => e.type === "custom_emoji" &&
    /^\d{1,30}$/.test(String(e.custom_emoji_id)) &&
    Number.isInteger(e.offset) && Number.isInteger(e.length) &&
    e.offset >= 0 && e.length > 0 && e.offset + e.length <= source.length)
    .sort((a,b) => a.offset - b.offset);
  let result = "", cursor = 0;
  for (const e of emojis) {
    if (e.offset < cursor) continue;
    result += escapeHtml(source.slice(cursor,e.offset));
    result += '<tg-emoji emoji-id="' + e.custom_emoji_id + '">' +
      escapeHtml(source.slice(e.offset,e.offset+e.length)) + '</tg-emoji>';
    cursor = e.offset+e.length;
  }
  return result + escapeHtml(source.slice(cursor));
}
module.exports = { emojiHtml };
