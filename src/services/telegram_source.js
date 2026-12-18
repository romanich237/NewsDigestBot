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
function hasMedia(message) {
  return message.find(".tgme_widget_message_photo_wrap, .tgme_widget_message_video_player, .tgme_widget_message_video_wrap, .tgme_widget_message_grouped_wrap, .tgme_widget_message_roundvideo, .tgme_widget_message_animation, .tgme_widget_message_document_wrap, video").filter((_,node)=>!message.find(".tgme_widget_message_link_preview, .tgme_widget_message_reply").toArray().some(parent=>parent===node||require("cheerio").contains(parent,node))).length>0;
}
function mediaCaption(text) {
  return /(?:^|[\n.!?]\s*)[\p{Emoji_Presentation}\s]*(?:кадры\s+(?:с|из|как|момент)|(?:на|в)\s+(?:фото|видео|кадрах|снимке)(?![\p{L}])|(?:фото|видео|снимки|кадры)\s*[:—-]|смотрите\s+(?:фото|видео)|(?:появились|опубликованы)\s+(?:кадры|фото|видео))/iu.test(text);
}
function postImage(message) {
  const photo = message.find(".tgme_widget_message_photo_wrap").first();
  const style = photo.attr("style") || "";
  const match = style.match(/background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/i);
  if (!match) return null;
  try {
    const url = new URL(match[1], "https://t.me");
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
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
    const media = hasMedia(message);
    const body = message.find(".tgme_widget_message_text").first().clone();
    body.find("script, style, .tgme_widget_message_link_preview, .tgme_widget_message_reply").remove();
    body.find("br").replaceWith("\n");
    const description = body.text().replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    const words = description.match(/[\p{L}\p{N}]+/gu) || [];
    if (mediaCaption(description) || (media && (description.length < 100 || words.length < 15))) return;
    if (/(?:^|\n)\s*(?:на правах рекламы|реклама\s*[:—-]|erid\s*[:=])/iu.test(description)) return;
    if (!description || !/[\p{L}\p{N}]/u.test(description)) return;
    const published = Date.parse(message.find(".tgme_widget_message_date time").first().attr("datetime") || "");
    if (!Number.isFinite(published) || published > Date.now() + 300000) return;
    const url = "https://t.me/" + channel + "/" + match[2];
    const title = Array.from(description.split("\n").find(line => line.trim()) || description).slice(0, 160).join("");
    posts.set(url, {
      title, description: description.slice(0, 20000), url,
      publishedAt: new Date(published).toISOString(),
      source, sourceType: "telegram", originalImage: postImage(message)
    });
  });
  return [...posts.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, maxPosts);
}

async function fetchChannel(channel, maxPosts, timeout = 15000) {
  channel = normalizeChannel(channel);
  const limit = Math.max(1, Math.min(100, Number(maxPosts)||20));
  const deadline = Date.now()+timeout;
  const posts = new Map();
  let before;
  for(let page=0;page<4;page++){
    const remaining=deadline-Date.now();
    if(remaining<=0)break;
    let response;
    try{
      response=await axios.get("https://t.me/s/"+channel,{
        params:before?{before}:undefined,timeout:remaining,maxRedirects:0,maxContentLength:12*1024*1024,responseType:"text",
        headers:{"User-Agent":"Mozilla/5.0","Accept":"text/html","Accept-Language":"ru,en;q=0.8"}
      });
    }catch(error){if(page===0)throw error;break;}
    for(const post of parsePosts(response.data,channel,limit))posts.set(post.url,post);
    if(posts.size>=limit)break;
    const $=cheerio.load(response.data);
    const ids=$(".tgme_widget_message[data-post]").toArray().map(node=>($(node).attr("data-post")||"").split("/")).filter(parts=>parts[0].toLowerCase()===channel&&/^\d+$/.test(parts[1])).map(parts=>Number(parts[1]));
    const next=Math.min(...ids);
    if(!Number.isFinite(next)||next<=1||(before&&next>=before))break;
    before=next;
  }
  return [...posts.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,limit);
}


async function inspectChannel(value, botToken) {
  const raw=String(value||"").trim();
  const invite=raw.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/(?:\+|joinchat\/)([A-Za-z0-9_-]+)/i);
  const privatePost=raw.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/c\/(\d+)(?:\/\d+)?\/?$/i);
  if(invite||privatePost)return {ok:false,isPrivate:true,username:null,title:null,posts:0,textPosts:0,botMember:null,message:"Это ссылка на приватный канал. Публичная лента t.me/s для него недоступна; Bot API не позволяет получать историю старых публикаций."};
  const channel=normalizeChannel(raw);
  let response;
  try {
    response=await axios.get("https://t.me/s/"+channel,{
      timeout:20000,maxRedirects:5,maxContentLength:12*1024*1024,responseType:"text",
      headers:{
        "User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language":"ru,en;q=0.8"
      }
    });
  } catch(error) {
    const status=error.response?.status;
    if(status===403||status===404||status===410)return {ok:false,isPrivate:status===403,username:channel,title:null,posts:0,textPosts:0,botMember:null,message:status===403?"Telegram ограничил просмотр канала. Он может быть приватным или недоступным с этого сервера.":"Канал не найден или публичный предпросмотр отключён."};
    throw new Error(status?"Telegram вернул HTTP "+status:error.message||"Не удалось открыть страницу канала");
  }
  const $=cheerio.load(response.data);
  const title=$(".tgme_channel_info_header_title").first().text().replace(/\s+/g," ").trim();
  const pageText=$("body").text().toLowerCase();
  const privatePage=/this channel is private|канал является приватным|private channel|channel is unavailable/.test(pageText);
  const nodes=$(".tgme_widget_message[data-post]");
  const rawTextPosts=nodes.filter((_,node)=>!!$(node).find(".tgme_widget_message_text").first().text().trim()).length;
  const mediaPosts=nodes.filter((_,node)=>hasMedia($(node))).length;
  const textPosts=parsePosts(response.data,channel,Number.MAX_SAFE_INTEGER).length;
  if(privatePage||(!title&&!nodes.length)) {
    return {ok:false,isPrivate:privatePage,username:channel,title:null,posts:nodes.length,textPosts,botMember:null,message:privatePage?"Канал приватный: публичная лента t.me/s недоступна.":"Telegram не показал публичную ленту. Проверь имя канала или доступность с сервера."};
  }
  let botMember=null;
  if(botToken&&!/^YOUR_|^CHANGE_ME/.test(botToken)) {
    try {
      const me=await axios.get("https://api.telegram.org/bot"+botToken+"/getMe",{timeout:8000});
      const chat=await axios.get("https://api.telegram.org/bot"+botToken+"/getChat",{params:{chat_id:"@"+channel},timeout:8000});
      if(me.data?.ok&&chat.data?.ok) {
        const member=await axios.get("https://api.telegram.org/bot"+botToken+"/getChatMember",{params:{chat_id:chat.data.result.id,user_id:me.data.result.id},timeout:8000});
        botMember=!!member.data?.ok&&!["left","kicked"].includes(member.data.result?.status);
      }
    } catch {}
  }
  return {ok:true,isPrivate:false,username:channel,title:title||"@"+channel,posts:nodes.length,textPosts,botMember,rawTextPosts,mediaPosts,message:"Публичный канал доступен. На последней странице: всего "+nodes.length+", с текстом "+rawTextPosts+", с медиа "+mediaPosts+", подходят для дайджеста "+textPosts+". "+(textPosts?"":"Подходящих новостей на этой странице нет; при сборе проверяются более старые публикации.")};
}

module.exports = { hasMedia, mediaCaption, normalizeChannel, parsePosts, fetchChannel, channelTitle, inspectChannel };
