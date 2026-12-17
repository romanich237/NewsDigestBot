const axios = require("axios");
const {validHttpUrl} = require("../utils");
const {resolveLlm} = require("./llm_config");

async function searchNews(config, tracker) {
  const provider=config.ai?.provider;
  if (!["openai","gemini"].includes(provider)||config.ai.web_search===false) return [];
  const cfg=resolveLlm(config);
  if(!cfg.api_key || /^YOUR_/.test(cfg.api_key)) return [];
  // Tool charges are not included in local token budgets; do not bypass a configured cap.
  if(config.monitoring?.daily_ai_usd || config.monitoring?.monthly_ai_usd) return [];
  const query="Найди до 8 свежих новостей за последние "+Math.min(168,config.digest.lookback_hours||48)+" часов по темам: "+(config.digest.exclude_only?"любые актуальные темы":(config.digest.keywords||[]).join(", ").slice(0,700)||"любые актуальные темы")+"; исключи темы: "+(config.digest.exclude_keywords||[]).join(", ").slice(0,700)+". Используй интернет-поиск. Для каждого материала приведи точный заголовок, дату публикации ISO, короткое описание и ссылку на оригинал. Ответ JSON массив title, publishedAt, description, url. Не выдумывай даты и ссылки. Не включай рекламу.";
  const opts={timeout:Math.min(cfg.timeout_ms||90000,90000),maxRedirects:0,maxContentLength:2097152};
  let raw="", links=new Set(), usage={};
  if(provider==="openai") {
    const {data}=await axios.post("https://api.openai.com/v1/responses",{model:cfg.model,input:query,tools:[{type:"web_search"}],include:["web_search_call.action.sources"],max_output_tokens:Math.min(cfg.max_output_tokens||8192,4096)}, {...opts,headers:{Authorization:"Bearer "+cfg.api_key}});
    for(const item of data.output||[]) {
      for(const source of item.action?.sources||[]) if(validHttpUrl(source.url)) links.add(source.url);
      for(const part of item.content||[]) {
        if(part.type==="output_text") raw+=part.text||"";
        for(const a of part.annotations||[]) if(a.type==="url_citation"&&validHttpUrl(a.url))links.add(a.url);
      }
    }
    usage={prompt_tokens:data.usage?.input_tokens,completion_tokens:data.usage?.output_tokens,total_tokens:data.usage?.total_tokens};
  } else {
    const {data}=await axios.post("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(cfg.model.replace(/^models\//,""))+":generateContent",{contents:[{parts:[{text:query}]}],tools:[{google_search:{}}],generationConfig:{maxOutputTokens:Math.min(cfg.max_output_tokens||8192,4096)}},{...opts,headers:{"x-goog-api-key":cfg.api_key}});
    const candidate=data.candidates?.[0];
    raw=(candidate?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||"").join("");
    for(const chunk of candidate?.groundingMetadata?.groundingChunks||[]) if(validHttpUrl(chunk.web?.uri)) links.add(chunk.web.uri);
    usage={prompt_tokens:data.usageMetadata?.promptTokenCount,completion_tokens:(data.usageMetadata?.candidatesTokenCount||0)+(data.usageMetadata?.thoughtsTokenCount||0),total_tokens:data.usageMetadata?.totalTokenCount};
  }
  tracker?.trackLlm(provider,cfg.model,"web_search",usage);
  let rows;
  try { rows=JSON.parse(raw.replace(/^\s*```(?:json)?/i,"").replace(/```\s*$/,"").trim()); } catch { return []; }
  if(!Array.isArray(rows)) return [];
  const verified=[];
  for(const row of rows.slice(0,8)) {
    if(!row||!links.has(row.url)||!row.title||!Number.isFinite(Date.parse(row.publishedAt))) continue;
    if(Date.parse(row.publishedAt)>Date.now()+300000) continue;
    verified.push({title:String(row.title).slice(0,300),description:String(row.description||"").slice(0,2000),url:row.url,publishedAt:new Date(row.publishedAt).toISOString(),source:new URL(row.url).hostname,sourceType:"ai_search"});
  }
  return verified;
}
module.exports={searchNews};
