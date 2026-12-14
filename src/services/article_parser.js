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
async function fetchArticle(value, cfg) {
  let url = new URL(value);
  for (let i=0;i<4;i++) {
    if (url.protocol !== "https:" || url.username || url.password || url.port || net.isIP(url.hostname.replace(/^\[|\]$/g,"")) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)) throw new Error("Недопустимый адрес статьи");
    const r = await axios.get(url.href,{httpsAgent:publicAgent,proxy:false,maxRedirects:0,timeout:cfg.timeout_ms,maxContentLength:2*1024*1024,responseType:"text",validateStatus:s=>s>=200&&s<400,headers:{Accept:"text/html","User-Agent":"NewsDigestBot/1.5.5"}});
    if (r.status>=300) { if(!r.headers.location) return ""; url=new URL(r.headers.location,url); continue; }
    if (!/text\/html|application\/xhtml\+xml/i.test(r.headers["content-type"]||"")) return "";
    return extractArticle(r.data,cfg.max_chars);
  }
  return "";
}
module.exports={extractArticle,fetchArticle};
