const axios = require("axios");
const cheerio = require("cheerio");
const { randomUUID, createHash } = require("crypto");
const { publicAgent } = require("./social_sources");
const { quietNow, intervalMs } = require("./publication_pacer");
const { bodyFor, completePrefix } = require("./post_format");
const { removeAttribution, cleanBody, linkBody } = require("./source_link");
const { validHttpUrl } = require("../utils");

function mastodonOrigin(value) {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash || u.pathname !== "/" || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) || /^\d+(?:\.\d+){3}$/.test(u.hostname)) throw new Error("Укажи HTTPS-адрес сервера Mastodon");
  return u.origin;
}
function targets(config) {
  const result = [];
  for (const service of ["vk", "mastodon"]) {
    const cfg = config.publication?.[service];
    if (!cfg?.enabled) continue;
    const address = service === "vk" ? String(cfg.group_id) : mastodonOrigin(cfg.server);
    const id = createHash("sha256").update(service + ":" + address + ":" + cfg.token).digest("hex");
    result.push({service,cfg,id,address});
  }
  return result;
}
function plain(html) {
  const $ = cheerio.load(String(html || ""), {}, false);
  $("script,style").remove();
  $("br").replaceWith("\n");
  $("p,div,li,blockquote").append("\n");
  return $.root().text().trim();
}
function hashtags(entry, count) {
  const title = String(entry.title || entry.item.title || "").normalize("NFKC");
  const stop = new Set("который которая которые стало стали будет будут после перед новый новая новые снова почему когда такой также более около своих своих заявил сообщила сообщили сообщает рассказал новости сегодня теперь может могут этого своей между через время года году России".toLowerCase().split(" "));
  const words = title.match(/[\p{L}][\p{L}\p{N}_]{2,29}/gu) || [];
  const unique = new Map();
  for (const word of words) {
    const key = word.toLowerCase();
    if (!stop.has(key) && !unique.has(key)) unique.set(key, word);
  }
  return [...unique.values()].slice(0,count).map(word=>"#"+word);
}
function textFor(entry, config, max, tags = []) {
  const title = removeAttribution(entry.title || entry.item.title,entry.item.source);
  const raw = bodyFor(entry,config);
  const body = raw ? plain(linkBody(cleanBody(raw,entry.item.source,entry.item.url),title,entry.item.url,entry.source_anchor,false)) : [title,removeAttribution(entry.summary || entry.item.description,entry.item.source)].filter(Boolean).join("\n\n");
  const link = config.digest.show_source !== false && validHttpUrl(entry.item.url) ? "\n\n"+entry.item.url : "";
  const selected = [...tags];
  while (selected.length && Array.from(link+"\n\n"+selected.join(" ")).length > max-40) selected.pop();
  const tail = link + (selected.length ? "\n\n"+selected.join(" ") : "");
  const suffix = Array.from(tail);
  if (suffix.length >= max) throw new Error("Ссылка превышает лимит публикации");
  const chars = Array.from(body), room = max-suffix.length;
  if(chars.length<=room)return body+tail;
  const titleRoom=Array.from(title).length;
  if(titleRoom>room)throw new Error("Заголовок не помещается в лимит площадки");
  const rest=body.startsWith(title)?body.slice(title.length).trimStart():body;
  const shortened=completePrefix(rest,Math.max(0,room-title.length-2));
  return title+(shortened?"\n\n"+shortened:"")+tail;
}
async function send(target, row) {
  const opts = {timeout:20000,maxRedirects:0,maxContentLength:1048576,proxy:false,httpsAgent:publicAgent};
  if (target.service === "vk") {
    const body = new URLSearchParams({owner_id:"-"+target.address,from_group:"1",message:row.body,access_token:target.cfg.token,v:"5.199",guid:row.id});
    const {data} = await axios.post("https://api.vk.com/method/wall.post",body,opts);
    if (!data?.response?.post_id) throw new Error("VK API: "+(data?.error?.error_code || "неизвестная ошибка"));
  } else {
    const {data} = await axios.post(target.address+"/api/v1/statuses",{status:row.body,visibility:target.cfg.visibility},{...opts,headers:{Authorization:"Bearer "+target.cfg.token,"Idempotency-Key":row.id}});
    if (!data?.id) throw new Error("Mastodon: нет ID публикации");
  }
}
class SocialPublisher {
  constructor(db,config) { this.db=db; this.config=config; }
  enqueue(items) {
    for (const target of targets(this.config)) for (const entry of items) {
      const key = createHash("sha256").update(target.id+":"+entry.item.url).digest("hex");
      try {
        const max = target.cfg.max_chars;
        this.db.enqueueSocial({id:randomUUID(),key,target:target.id,body:textFor(entry,this.config,max,target.service==="mastodon" && target.cfg.auto_hashtags !== false ? hashtags(entry,target.cfg.hashtag_count ?? 3) : [])});
      } catch(e) { console.warn("[SOCIAL] Не удалось подготовить публикацию:",e.message); }
    }
  }
  async drain(stopped = ()=>false) {
    const schedule = this.config.schedule;
    for (const target of targets(this.config)) {
      for (const row of this.db.pendingSocial(target.id)) {
        if (stopped() || quietNow(schedule,Date.now())) return;
        const state = this.db.getPublicationState("social:"+target.id);
        if (schedule.post_interval_min_minutes && state && state.next_at>Date.now()) break;
        try {
          if (Array.from(row.body).length > target.cfg.max_chars) {
            // Previously queued posts may exceed a newly lowered limit. Retain trailing source links where possible.
            const sections = row.body.split("\n\n");
            const tail = [];
            while (sections.length > 1 && /^(?:https?:\/\/|#)/u.test(sections.at(-1))) tail.unshift(sections.pop());
            while (tail.length && Array.from("\n\n"+tail.join("\n\n")).length >= target.cfg.max_chars) tail.pop();
            const suffix = tail.length ? "\n\n"+tail.join("\n\n") : "";
            const chars = Array.from(sections.join("\n\n")), room = target.cfg.max_chars-Array.from(suffix).length;
            const shortened=completePrefix(chars.join(""),room);
            if(!shortened)throw new Error("Публикация не помещается в новый лимит");
            row.body=shortened+suffix;
          }
          await send(target,row);
          this.db.finishSocial(row.id);
          const now=Date.now();
          this.db.setPublicationState("social:"+target.id,now,now+intervalMs(schedule),schedule.post_interval_min_minutes||0,schedule.post_interval_max_minutes||0);
        } catch(e) {
          this.db.retrySocial(row.id,Date.now()+Math.min(3600000,60000*2**Math.min(row.attempts,6)));
          console.warn("[SOCIAL] "+target.service+": публикация отложена ("+(e.response?.status || "ошибка API")+")");
          break;
        }
      }
    }
  }
}
module.exports = {SocialPublisher,mastodonOrigin,textFor,hashtags};
