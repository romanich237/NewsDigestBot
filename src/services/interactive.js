const {escapeHtml}=require("../utils");
const {visibleLength,telegramLimit,footerTail}=require("./post_format");
const positive=["👍","❤️","🔥","👏","😁","🙂","💯","❤"];
const negative=["👎","🤬","😡","🤔","😢","💔","😐","🙈"];
const cache=new Map();
async function appendInteractive(telegram,chatId,html,entry,config) {
  if(!config.telegram.interactive_enabled||!entry?.opinion)return html;
  const opinion=entry.opinion;
  const fields=[opinion.question,opinion.positive,opinion.negative];
  if(fields.some(x=>typeof x!=="string"||!x.trim()||x.length>100||/[\r\n]/.test(x)))return html;
  if(/погиб|убийств|теракт|смерт|суицид|изнасил|трагеди|тяжел.*болезн/i.test(entry.title+" "+entry.summary))return html;
  let chat;
  const key=String(chatId);
  try {
    const saved=cache.get(key);
    if(saved&&saved.until>Date.now())chat=saved.chat;
    else {
      chat=await telegram.getChat(chatId);
      if(cache.size>=200)cache.clear();
      cache.set(key,{chat,until:Date.now()+60000});
    }
  } catch{return html;}
  if(chat.type!=="channel")return html;
  const available=chat.available_reactions;
  const allowed=Array.isArray(available)?available.filter(x=>x.type==="emoji").map(x=>x.emoji):["👍","👎"];
  const yes=positive.find(x=>allowed.includes(x)),no=negative.find(x=>allowed.includes(x));
  if(!yes||!no)return html;
  const block="\n\n<b>"+escapeHtml(fields[0])+"</b>\n"+yes+" — "+escapeHtml(fields[1])+"\n"+no+" — "+escapeHtml(fields[2]);
  const tail=footerTail(config);
  if(tail&&!html.endsWith(tail))return html;
  const body=tail?html.slice(0,-tail.length):html;
  const result=body+block+tail;
  return visibleLength(result)<=telegramLimit(config)?result:html;
}
module.exports={appendInteractive};
