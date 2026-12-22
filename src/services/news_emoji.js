const cheerio=require("cheerio");
const {pack}=require("../bot/emoji");
const segmenter=new Intl.Segmenter("ru",{granularity:"grapheme"});
const isEmoji=s=>/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(s);
function catalog(config){
  const rows=Array.isArray(config.digest?.emoji_catalog)?config.digest.emoji_catalog:[];
  return new Map([...pack.map(x=>[x.id,x.emoji]),...rows.slice(0,200).map(x=>String(x).split("|"))].filter(([id,e])=>/^\d{1,30}$/.test(id)&&e&&isEmoji(e)&&[...segmenter.segment(e)].length===1));
}
function maximum(config){return config.digest?.emoji_enabled?Math.max(0,Math.min(10,Number(config.digest.emoji_max)||0)):0;}
function instruction(config){
  const max=maximum(config);
  if(!max)return " Не добавляй эмодзи в новость.";
  return " Используй по смыслу не более "+max+" эмодзи в body_html и дополнительно один тематический обычный эмодзи в начале title (без HTML); не добавляй эмодзи в summary. Для обычной новости используй 2–4 смысловых акцента в тексте, для длинной — до разрешённого лимита. Чередуй эмодзи по теме, используй их в начале важных абзацев и пунктов списка. Не повторяй один символ без необходимости. При включенных премиум-эмодзи предпочитай их в тексте; заголовок будет преобразован при отправке. Не используй декоративные эмодзи в трагических новостях. "+(config.digest.emoji_premium?"Разрешенные премиум-эмодзи (ID|символ): "+[...catalog(config)].map(x=>x.join("|")).join(", ")+". Используй <tg-emoji emoji-id=\"ID\">символ</tg-emoji> только из списка.":"Используй только обычные эмодзи.");
}
function clean(html,config){
  const $=cheerio.load(html,{},false), allowed=catalog(config);let left=maximum(config);
  function walk(n){
    if(n.name==="tg-emoji"){
      const id=$(n).attr("emoji-id"),e=allowed.get(id);
      if(left>0&&config.digest?.emoji_premium&&e){left--;$(n).replaceWith($("<tg-emoji>").attr("emoji-id",id).text(e));}
      else {const plain=$(n).text();const keep=left>0&&isEmoji(plain)?[...segmenter.segment(plain)].find(x=>isEmoji(x.segment))?.segment:"";if(keep)left--;$(n).replaceWith(keep? $("<span>").text(keep).contents():"");}
      return;
    }
    if(n.type==="text"){n.data=[...segmenter.segment(n.data)].map(({segment})=>{if(!isEmoji(segment))return segment;if(left<=0)return "";left--;return segment;}).join("");return;}
    for(const child of [...(n.children||[])])walk(child);
  }
  walk($.root()[0]);return $.html();
}
module.exports={instruction,clean,catalog};
