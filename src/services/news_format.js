const { bodyFor, visibleLength } = require("./post_format");
const { removeAttribution, cleanBody, linkedTitle, linkBody, isTelegramSource, stripTelegramSourceText } = require("./source_link");
const { escapeHtml } = require("../utils");
function formatNews(entry, config) {
    const source = entry.item.source;
    const url = entry.item.url;
    const telegramSource = isTelegramSource(entry.item);
    const cleanText = value => {
      const text = removeAttribution(value, source);
      return telegramSource ? stripTelegramSourceText(text) : text;
    };
    const title = cleanText(entry.title || entry.item.title);
    const summary = cleanText(entry.summary || entry.item.description || "");
    const showSource = config.digest?.show_source !== false && !telegramSource;
    const raw = bodyFor(entry, config);
    if (raw) {
      const cleaned = cleanBody(raw, source, url, telegramSource);
      if (visibleLength(cleaned.trim()) > 0) return linkBody(cleaned, title, url, entry.source_anchor, showSource);
    }
    const heading = "<b>" + linkedTitle(title, url, entry.source_anchor, showSource) + "</b>";
    return [heading, summary !== title ? escapeHtml(summary) : ""].filter(Boolean).join("\n\n");
  }

module.exports={formatNews};
