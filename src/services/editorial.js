const {jaccard}=require("../utils");
function identity(item){
  try {const u=new URL(item.url);return u.hostname==="t.me"?"t.me/"+u.pathname.split("/").filter(Boolean)[0]:u.hostname.replace(/^www\./,"");}catch{return "";}
}
function matches(item,value){const v=String(value).trim().toLowerCase(),host=identity(item);return !!v&&(host===v||host.endsWith("."+v)||String(item.source||"").toLowerCase()===v);}
function editorial(items,cfg={}){
  const priority=[...(cfg.primary_sources||[]),...(cfg.source_priority||[])], blacklist=cfg.source_blacklist||[];
  const rank=x=>{const i=priority.findIndex(v=>matches(x,v));return i<0?priority.length:i;};
  const sorted=items.filter(x=>!blacklist.some(v=>matches(x,v))).sort((a,b)=>rank(a)-rank(b)||new Date(b.publishedAt)-new Date(a.publishedAt));
  const groups=[];
  for(const item of sorted){
    const group=groups.find(g=>g[0].url===item.url|| (Math.abs(new Date(g[0].publishedAt)-new Date(item.publishedAt))<=86400000 && jaccard(g[0].title,item.title)>=(cfg.merge_similarity||0.75)));
    if(group)group.push(item);else groups.push([item]);
  }
  return groups.flatMap(group=>{
    const distinct=[...new Map(group.filter(x=>identity(x)).map(x=>[identity(x),x])).values()];
    if(cfg.verify_sources&&distinct.length<(cfg.min_sources||2))return [];
    const primary=group[0];
    return [{...primary,related:distinct.filter(x=>x.url!==primary.url).slice(0,5),sourceCount:distinct.length}];
  });
}
module.exports={editorial,identity,matches};
