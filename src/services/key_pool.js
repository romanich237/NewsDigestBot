const states=new Map();
function keys(cfg){return [...new Set([cfg.api_key,...(cfg.extra_keys||[]).map(x=>x.api_key)].filter(x=>typeof x==="string"&&x.trim()&&!/^(YOUR_|CHANGE_ME|PASTE_)/.test(x)))];}
async function withKeys(cfg,run){const list=keys(cfg);let last;for(const key of list){const id=require("crypto").createHash("sha256").update(String(cfg.provider||cfg.base_url||"")+key).digest("hex");if((states.get(id)||0)>Date.now())continue;try{return await run(key);}catch(e){last=e;const status=e.response?.status||e.status;if(![401,402,403,429].includes(status))throw e;states.set(id,Date.now()+(status===429?60000:300000));}}throw last||new Error("Нет доступных API-ключей");}
module.exports={keys,withKeys};
