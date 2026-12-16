const axios = require("axios");
const { validHttpUrl } = require("../utils");
const { limited } = require("./resource_limits");

const options = {timeout:12000,maxRedirects:0,maxContentLength:2097152};
async function hackerNews(config,tracker) {
  const cfg=config.news_sources.hacker_news;
  if(!cfg?.enabled) return [];
  const feed=["topstories","newstories","beststories"].includes(cfg.feed)?cfg.feed:"topstories";
  const base="https://hacker-news.firebaseio.com/v0/";
  const get=async path=>{
    tracker?.trackHttp("hacker_news","news.fetch");
    return (await axios.get(base+path,options)).data;
  };
  const ids=await get(feed+".json");
  if(!Array.isArray(ids)) return [];
  const output=[];
  const limit=Math.min(50,Math.max(1,Number(cfg.limit)||20));
  const cutoff=Date.now()-(config.digest.lookback_hours||48)*3600000;
  for(let i=0;i<Math.min(ids.length,limit)&&i<50;i+=4) {
    const batch=ids.slice(i,Math.min(i+4,limit)).filter(Number.isSafeInteger);
    const rows=await Promise.allSettled(batch.map(id=>limited(()=>get("item/"+id+".json"))));
    for(const row of rows) {
      if(row.status!=="fulfilled")continue;
      const item=row.value;
      if(!item||item.type!=="story"||item.dead||item.deleted||!item.title||!validHttpUrl(item.url)||!Number.isFinite(item.time)||item.time*1000<cutoff||item.time*1000>Date.now()+300000||(item.score||0)<(cfg.min_score||0))continue;
      output.push({title:String(item.title),description:String(item.text||"").replace(/<[^>]*>/g," "),url:item.url,publishedAt:new Date(item.time*1000).toISOString(),source:"Hacker News",sourceType:"hacker_news"});
    }
  }
  return output;
}
async function currents(config,tracker) {
  const cfg=config.news_sources.currents;
  if(!cfg?.enabled||!cfg.api_key||/^YOUR_/.test(cfg.api_key))return [];
  const quota=config.monitoring?.free_limits?.currents;
  const limit=Math.min(250,Number(quota?.requests)>0?Number(quota.requests):250);
  if((tracker?.quotaUsage("currents","day")||0)>=limit)return [];
  tracker?.trackHttp("currents","news.fetch");
  const {data}=await require("./key_pool").withKeys({...cfg,provider:"currents"},key=>axios.get("https://api.currentsapi.services/v1/latest-news",{...options,headers:{Authorization:"Bearer "+key},params:{language:cfg.language||"ru",page_size:Math.min(50,Math.max(1,Number(cfg.page_size)||20))}}));
  if(!Array.isArray(data?.news))return [];
  return data.news.filter(item=>item?.title&&validHttpUrl(item.url)&&Number.isFinite(Date.parse(item.published))).slice(0,Math.min(50,Number(cfg.page_size)||20)).map(item=>({title:String(item.title),description:String(item.description||""),url:item.url,publishedAt:new Date(item.published).toISOString(),source:new URL(item.url).hostname,sourceType:"currents"}));
}
module.exports={hackerNews,currents};
