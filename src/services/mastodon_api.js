const axios = require("axios");
const cheerio = require("cheerio");
const {publicAgent} = require("./social_sources");
function endpoint(cfg) {
  const u = new URL(cfg.server);
  if(u.protocol!=="https:" || u.username || u.password || u.port || u.search || u.hash || u.pathname!=="/" || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) || /^\d+(?:\.\d+){3}$/.test(u.hostname)) throw Error("Mastodon API: неверный сервер");
  let route;
  switch(cfg.timeline) {
    case "home": route="home"; break;
    case "list": if(!/^\d+$/.test(cfg.list_id)) throw Error("Mastodon API: ID списка"); route="list/"+cfg.list_id; break;
    case "tag": if(!/^[\p{L}\p{N}_]+$/u.test(cfg.hashtag)) throw Error("Mastodon API: хэштег без #"); route="tag/"+encodeURIComponent(cfg.hashtag); break;
    case "public": case "local": route="public"; break;
    default: throw Error("Mastodon API: тип ленты");
  }
  return u.origin+"/api/v1/timelines/"+route;
}
async function fetchMastodon(cfg,request=axios.get) {
  const url=endpoint(cfg);
  const {data}=await request(url,{params:{limit:cfg.limit, ...(cfg.timeline==="local"?{local:true}:{})},headers:cfg.token?{Authorization:"Bearer "+cfg.token}:{},timeout:15000,maxRedirects:0,maxContentLength:4194304,proxy:false,httpsAgent:publicAgent});
  if(!Array.isArray(data)) throw Error("Mastodon API: неверный ответ");
  return data.slice(0,cfg.limit).flatMap(post=>{
    if(!post || post.reblog || post.in_reply_to_id || post.visibility!=="public" || post.sensitive || post.spoiler_text) return [];
    const $=cheerio.load(String(post.content||""));
    $("script,style").remove(); $("br").replaceWith("\n"); $("p,li").append("\n");
    const description=$("body").text().trim().slice(0,20000);
    const date=Date.parse(post.created_at);
    if(!description || !Number.isFinite(date) || !/^https?:\/\//i.test(post.url||"")) return [];
    return [{title:Array.from(description.split("\n")[0]).slice(0,160).join(""),description,url:post.url,publishedAt:new Date(date).toISOString(),source:post.account?.acct||"Mastodon",sourceType:"mastodon"}];
  });
}
module.exports={endpoint,fetchMastodon};
