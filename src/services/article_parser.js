const axios = require("axios");
const cheerio = require("cheerio");
const net = require("net");
const { publicAgent } = require("./social_sources");

function extractArticle(html, maxChars = 12000) {
  const $ = cheerio.load(html);
  $("script,style,noscript,nav,footer,header,aside,form,iframe,button").remove();
  const candidates = $("article,main,[role=main],[itemprop=articleBody]").toArray();
  const texts = candidates.map(el => $(el).find("p").map((_, p) => $(p).text().trim()).get().filter(Boolean).join("\n\n"));
  const text = texts.sort((a,b) => b.length-a.length)[0] || $("body p").map((_,p)=>$(p).text().trim()).get().filter(Boolean).join("\n\n");
  return text.replace(/[ \t]+/g," ").trim().slice(0,maxChars);
}
async function fetchArticle(value, cfg, onMeta) {
  let url = new URL(value);
  for (let i=0;i<4;i++) {
    if (url.protocol !== "https:" || url.username || url.password || url.port || net.isIP(url.hostname.replace(/^\[|\]$/g,"")) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)) throw new Error("Недопустимый адрес статьи");
    const r = await axios.get(url.href,{httpsAgent:publicAgent,proxy:false,maxRedirects:0,timeout:cfg.timeout_ms,responseType:"stream",signal:AbortSignal.timeout(cfg.timeout_ms),validateStatus:s=>s>=200&&s<400,headers:{Accept:"text/html","User-Agent":"NewsDigestBot/1.5.5"}});
    if (r.status>=300) { r.data.destroy(); if(!r.headers.location) return ""; url=new URL(r.headers.location,url); continue; }
    if (!/text\/html|application\/xhtml\+xml/i.test(r.headers["content-type"]||"")) { r.data.destroy(); return ""; }
    const chunks=[]; let size=0;
    try {
      for await(const chunk of r.data) {
        size+=chunk.length;
        if(size>1048576) throw new Error("Статья слишком большая");
        chunks.push(chunk);
      }
      const html=Buffer.concat(chunks).toString("utf8");
      if(onMeta){const $=cheerio.load(html);const raw=$('meta[property="og:image"],meta[name="twitter:image"]').first().attr("content");try{const image=new URL(raw,url);if(image.protocol==="https:"&&!image.username&&!image.password&&!image.port&&!net.isIP(image.hostname)&&image.hostname.includes("."))onMeta({image:image.href});}catch{}}
      return extractArticle(html,cfg.max_chars);
    } finally { r.data.destroy(); }
  }
  return "";
}
module.exports={extractArticle,fetchArticle};
