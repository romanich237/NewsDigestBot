const {allowed,maxChanges}=require("./config");
function snapshot(config) {
  return Object.fromEntries(allowed.map(path=>[path,path.split(".").reduce((obj,key)=>obj?.[key],config)]).filter(([,v])=>v!==undefined));
}
function changesFor(config,changes) {
  const values=snapshot(config);
  if(!Array.isArray(changes)||changes.length>maxChanges)throw new Error("Некорректный план изменений");
  const seen=new Set();
  return changes.map(change=>{
    const {path,value}=change||{};
    if(!Object.hasOwn(values,path)||seen.has(path))throw new Error("Недопустимая настройка");
    seen.add(path);
    const old=values[path];
    if(Array.isArray(old)?!Array.isArray(value)||value.length>100||value.some(x=>typeof x!=="string"||x.length>1000):typeof old!==typeof value)throw new Error("Некорректное значение");
    if(typeof value==="string"&&value.length>8000)throw new Error("Слишком длинное значение");
    if(typeof value==="number"&&!Number.isFinite(value))throw new Error("Некорректное число");
    return {path,value,old};
  });
}
module.exports={snapshot,changesFor};
