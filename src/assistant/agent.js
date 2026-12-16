const fs=require("fs");
const path=require("path");
const {maxMessage}=require("./config");
const {snapshot,changesFor}=require("./tools");
const prompt=fs.readFileSync(path.join(__dirname,"prompt.txt"),"utf8");
async function propose(config,llm,message,history=[]) {
  if(typeof message!=="string"||!message.trim()||message.length>maxMessage)throw new Error("Введите сообщение до 3000 символов");
  if(!llm)throw new Error("Сначала подключи модель ИИ");
  const recent=Array.isArray(history)?history.slice(-8).filter(x=>["user","assistant"].includes(x?.role)&&typeof x.content==="string").map(x=>({role:x.role,content:x.content.slice(0,maxMessage)})):[];
  const {value:raw,metrics}=await llm.chatDetailed([{role:"system",content:prompt+"\nРазрешённые настройки: "+JSON.stringify(snapshot(config))},...recent,{role:"user",content:message}]);
  const result=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));
  return {reply:String(result.reply||"").slice(0,8000),changes:changesFor(config,result.changes),metrics};
}
module.exports={propose};
