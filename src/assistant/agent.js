const fs=require("fs");
const path=require("path");
const {maxMessage}=require("./config");
const {snapshot,changesFor}=require("./tools");
const prompt=fs.readFileSync(path.join(__dirname,"prompt.txt"),"utf8");
async function propose(config,llm,message,history=[]) {
  if(typeof message!=="string"||!message.trim()||message.length>maxMessage)throw new Error("Введите сообщение до 3000 символов");
  if(/^(что ты умеешь|что умеешь|какие у тебя возможности|что ты можешь|привет|здравствуй|здравствуйте)[?! .]*$/iu.test(message.trim())){
    return {reply:"Помогу настроить расписание, источники новостей, темы, стиль публикаций и ограничения аудитории. Предложу изменения, которые можно подтвердить или отменить.",changes:[],metrics:{durationMs:0,total:0,known:true,local:true}};
  }
  if(!llm)throw new Error("Сначала подключи модель ИИ");
  const recent=Array.isArray(history)?history.slice(-4).filter(x=>["user","assistant"].includes(x?.role)&&typeof x.content==="string").map(x=>({role:x.role,content:x.content.slice(0,600)})):[];
  const {value:raw,metrics}=await llm.chatDetailed([{role:"system",content:prompt+"\nРазрешённые настройки: "+JSON.stringify(snapshot(config))},...recent,{role:"user",content:message}],{maxOutputTokens:2048});
  const result=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));
  return {reply:String(result.reply||"").slice(0,8000),changes:changesFor(config,result.changes),metrics};
}
module.exports={propose};
