const fs=require("fs");
const path=require("path");
const crypto=require("crypto");
function createHistory(root){
  const file=path.join(root,"data","assistant-history.json");
  function read(){
    try { const data=JSON.parse(fs.readFileSync(file,"utf8"));return Array.isArray(data)?data:[]; }
    catch(error){if(error.code==="ENOENT")return [];throw error;}
  }
  function write(data){
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    const temp=file+"."+crypto.randomBytes(8).toString("hex")+".tmp";
    try{fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:"wx"});fs.renameSync(temp,file);}
    finally{try{fs.unlinkSync(temp);}catch{}}
  }
  return {read,append(...messages){const data=read();data.push(...messages.map(x=>({...x,createdAt:new Date().toISOString()})));write(data);return data;},clear(){write([]);}};
}
module.exports={createHistory};
