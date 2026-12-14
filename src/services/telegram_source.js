const axios = require("axios");
const cheerio = require("cheerio");

function normalizeChannel(value) {
  if (typeof value !== "string") throw new Error("Укажи имя публичного канала");
  const input = value.trim();
  const match = input.match(/^(?:@|https:\/\/t\.me\/(?:s\/)?)?([a-zA-Z][a-zA-Z0-9_]{3,31})\/?$/i);
  if (!match) throw new Error("Укажи @канал или https://t.me/s/канал");
  return match[1].toLowerCase();
}

const titles=new Map();
const pending=new Map();
function parseTitle(html) {
  const $=cheerio.load(html);
  return $(".tgme_channel_info_header_title").first().text().replace(/\s+/g," ").trim();
}
function rememberTitle(channel,title) {
  if(!title)return;
  if(titles.size>=1000&&!titles.has(channel))titles.delete(titles.keys().next().value);
  titles.set(channel,{title,expires:Date.now()+86400000});
}
async function channelTitle(value,timeout=8000) {
  const channel=normalizeChannel(value);
  const cached=titles.get(channel);
  if(cached?.expires>Date.now())return cached.title;
  if(pending.has(channel))return pending.get(channel);
  const request=(async()=>{
    try {
      const response=await axios.get("https://t.me/s/"+channel,{timeout,maxRedirects:0,maxContentLength:4*1024*1024,responseType:"text"});
      const title=parseTitle(response.data);
      if(title){rememberTitle(channel,title);return title;}
    }catch{}
    return cached?.title||"@"+channel;
  })();
  pending.set(channel,request);
  try{return await request;}finally{pending.delete(channel);}
}
function parsePosts(html, channel, maxPosts = 20) {
  channel = normalizeChannel(channel);
  const $ = cheerio.load(html);
  const titleText = $(".tgme_channel_info_header_title").first().text().replace(/\s+/g," ").trim();
  rememberTitle(channel,titleText);
  const source = titleText || "@" + channel;
  const posts = new Map();
  $(".tgme_widget_message[data-post]").each((_, node) => {
    const message = $(node);
    const match = (message.attr("data-post") || "").match(/^([a-zA-Z0-9_]+)\/(\d+)$/);
    if (!match || match[1].toLowerCase() !== channel) return;
    if (message.find(".tgme_widget_message_service, .tgme_widget_message_sponsored").length) return;
    const body = message.find(".tgme_widget_message_text").first().clone();
    body.find("script, style, .tgme_widget_message_link_preview, .tgme_widget_message_reply").remove();
    body.find("br").replaceWith("\n");
    const description = body.text().replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!description || !/[\p{L}\p{N}]/u.test(description)) return;
    const published = Date.parse(message.find(".tgme_widget_message_date time").first().attr("datetime") || "");
    if (!Number.isFinite(published) || published > Date.now() + 300000) return;
    const url = "https://t.me/" + channel + "/" + match[2];
    const title = Array.from(description.split("\n").find(line => line.trim()) || description).slice(0, 160).join("");
    posts.set(url, {
      title, description: description.slice(0, 20000), url,
      publishedAt: new Date(published).toISOString(),
      source, sourceType: "telegram"
    });
  });
  return [...posts.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, maxPosts);
}

async function fetchChannel(channel, maxPosts, timeout = 15000) {
  channel = normalizeChannel(channel);
  const response = await axios.get("https://t.me/s/" + channel, {
    timeout, maxRedirects: 0, maxContentLength: 4 * 1024 * 1024,
    responseType: "text",
    headers: { "User-Agent": "NewsDigestBot/1.5 public news reader", Accept: "text/html" }
  });
  return parsePosts(response.data, channel, maxPosts);
}

module.exports = { normalizeChannel, parsePosts, fetchChannel, channelTitle };
