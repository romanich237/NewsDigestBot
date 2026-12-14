const axios = require("axios");
const Parser = require("rss-parser");
const cheerio = require("cheerio");
const dns = require("dns");
const https = require("https");
const net = require("net");

function publicIPv4(address) {
  if (net.isIP(address) !== 4) return false;
  const [a,b,c] = address.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
}
const publicAgent = new https.Agent({ family: 4, lookup(host, options, callback) {
  dns.lookup(host, { family: 4, all: true }, (error, records) => {
    if (error) return callback(error);
    if (!records.length || records.some(record => !publicIPv4(record.address))) return callback(new Error("Непубличный адрес источника"));
    if (options?.all) return callback(null, records);
    callback(null, records[0].address, 4);
  });
} });

function subreddit(value) {
  const match = String(value).trim().match(/^(?:https:\/\/(?:www\.)?reddit\.com\/r\/|r\/)?([a-zA-Z0-9_]{2,21})\/?$/);
  if (!match) throw new Error("Некорректный subreddit");
  return match[1].toLowerCase();
}

function mastodonFeed(value) {
  const url = new URL(String(value).trim());
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || net.isIP(url.hostname) ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname) ||
      !/^\/(?:@[a-zA-Z0-9_.-]+|tags\/[\p{L}\p{N}_-]+)(?:\.rss)?\/?$/u.test(decodeURI(url.pathname))) {
    throw new Error("Укажи HTTPS-адрес публичного аккаунта или хештега Mastodon");
  }
  url.pathname = url.pathname.replace(/\/$/, "").replace(/\.rss$/, "") + ".rss";
  return url.href;
}

function googleFeed(query, language, country) {
  const url = new URL("https://news.google.com/rss/search");
  url.search = new URLSearchParams({ q: query, hl: language, gl: country, ceid: country + ":" + language });
  return url.href;
}

function plain(html) {
  const $ = cheerio.load(String(html || ""));
  $("script,style").remove();
  $("br").replaceWith("\n");
  $("p,li").append("\n");
  return $("body").text().trim();
}

function parseFeed(feed, service, limit) {
  return (feed.items || []).map(item => {
    const date = Date.parse(item.isoDate || item.pubDate || "");
    const description = plain(item.content || item.contentSnippet || item.summary || "");
    const title = plain(item.title) || Array.from(description).slice(0, 160).join("");
    return {
      title, description: description.slice(0, 20000), url: item.link,
      publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : "",
      source: service === "google_news" ? (typeof item.sourceName === "string" ? item.sourceName : item.sourceName?._ || feed.title || "Google News") : (feed.title || service),
      sourceType: service
    };
  }).filter(item => item.title && item.publishedAt && /^https?:\/\//i.test(item.url || ""))
    .sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, limit);
}

async function fetchFeed(url, service, limit) {
  // Public RSS only. No account credentials or custom request headers.
  const response = await axios.get(url, {
    timeout: 15000, proxy: false, httpsAgent: publicAgent, maxContentLength: 4 * 1024 * 1024, maxRedirects: 0,
    responseType: "text", headers: { "User-Agent": "NewsDigestBot/1.5.2 RSS reader", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" }
  });
  const parser = new Parser({ customFields: { item: [["source", "sourceName"]] } });
  return parseFeed(await parser.parseString(response.data), service, limit);
}

module.exports = { subreddit, mastodonFeed, googleFeed, parseFeed, fetchFeed, publicAgent };
