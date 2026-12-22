const {sendFormatted,visibleLength,telegramLimit,footerTail}=require("./post_format");
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function attachment(message) {
  for(const type of ["photo","video","document"]) {
    const value=type==="photo"?message.photo?.at(-1):message[type];
    if(value?.file_id)return {type,id:value.file_id};
  }
}
function parseLink(text,button=true) {
  const parts=text.split("|").map(x=>x.trim());
  if(parts.length!==(button?3:2)||!parts[0]||parts[0].length>64)throw Error(button?"Формат: Название | https://ссылка | цвет":"Формат: Текст | https://ссылка");
  let url;
  try{url=new URL(parts[1]);}catch{throw Error("Некорректная ссылка.");}
  if(!["https:","http:"].includes(url.protocol)||url.username||url.password||url.href.length>2048)throw Error("Допустимы только HTTP/HTTPS ссылки без логина и пароля.");
  const styles={"обычный":"","бесцветный":"","бесцветная":"","без цвета":"","синий":"primary","зелёный":"success","зеленый":"success","красный":"danger"};
  const color=parts[2]?.toLowerCase();
  if(button&&!Object.hasOwn(styles,color))throw Error("Цвет: бесцветный, синий, зелёный или красный.");
  return {text:parts[0],url:url.href,...(button&&styles[color]?{style:styles[color]}:{})};
}
function withLinks(html,entry,config,chatId) {
  if(!entry.links?.length)return html;
  const tail=footerTail(config,chatId);
  const body=tail&&html.endsWith(tail)?html.slice(0,-tail.length):html;
  const result=body+"\n\n"+entry.links.map(x=>'<a href="'+esc(x.url)+'">'+esc(x.text)+'</a>').join("\n")+(body!==html?tail:"");
  if(visibleLength(result)>telegramLimit(config))throw Error("Ссылки превышают лимит поста.");
  return result;
}
async function sendManual(telegram,chatId,html,entry,config) {
  html=withLinks(html,entry,config,chatId);
  const keyboard=config.telegram.post_buttons_enabled!==false&&entry.buttons?.length?{inline_keyboard:entry.buttons.map(x=>[x])}:undefined;
  if(!entry.media&&entry.autoImage?.url) {
    const image=entry.autoImage;
    const credit=!image.original&&image.authorUrl?`\n\nФото: <a href="${esc(image.authorUrl)}">${esc(image.author)}</a> (${esc(image.provider||"")})`:"";
    const caption=html+credit;
    try {
      if(visibleLength(caption)<=1024&&config.ai?.format!=="rich_html")return await telegram.sendPhoto(chatId,image.url,{caption,parse_mode:"HTML",reply_markup:keyboard});
      await telegram.sendPhoto(chatId,image.url,credit?{caption:credit.trim(),parse_mode:"HTML"}:{});
    }catch(error){console.warn("[MANUAL IMAGE]",error.message);}
  }
  if(entry.media) {
    const method={photo:"sendPhoto",video:"sendVideo",document:"sendDocument"}[entry.media.type];
    if(visibleLength(html)<=1024&&config.telegram.output_format!=="rich_html") {
      return telegram.callApi(method,{chat_id:chatId,[entry.media.type]:entry.media.id,caption:html,parse_mode:"HTML",reply_markup:keyboard});
    }
    await telegram.callApi(method,{chat_id:chatId,[entry.media.type]:entry.media.id});
  }
  return sendFormatted(telegram,chatId,html,config,true,keyboard);
}
module.exports={attachment,parseLink,sendManual};
