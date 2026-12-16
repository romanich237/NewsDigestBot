const axios = require("axios");
const { createHash } = require("crypto");
const { completionUrl } = require("./llm_config");

class LlmClient {
  constructor(config, tracker, request = axios.post) {
    this.cfg = config;
    this.tracker = tracker;
    this.request = request;
    this.cache = new Map();
    this.failures = 0;
    this.retryAt = 0;
    this.tail = Promise.resolve();
    this.health = new Map();
  }
  chat(messages) {
    const task = this.tail.then(() => this.cachedChat(messages));
    this.tail = task.catch(() => {});
    return task;
  }
  chatDetailed(messages, options={}) {
    const started=Date.now();
    const task=this.tail.then(async()=>{
      const metrics={input:0,output:0,total:0,known:true,cached:false,model:null};
      const value=await this.cachedChat(messages,metrics,options);
      return {value,metrics:{...metrics,durationMs:Date.now()-started}};
    });
    this.tail=task.catch(()=>{});
    return task;
  }
  async cachedChat(messages, metrics, options={}) {
    const key = createHash("sha256").update(JSON.stringify([messages,options])).digest("hex");
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) { if(metrics)metrics.cached=true; return hit.value; }
    let value;
    if (this.cfg.backup?.enabled && Date.now() < this.retryAt) {
      value = await this.chatWith(this.cfg.backup, messages, metrics, options);
    } else {
      try {
        value = await this.chatWith(this.cfg, messages, metrics, options);
        this.failures = 0;
        this.retryAt = 0;
      } catch (error) {
        if (!this.cfg.backup?.enabled) throw error;
        if (++this.failures >= 3) this.retryAt = Date.now() + 300000;
        console.warn("[LLM] Переключение на резервную модель");
        value = await this.chatWith(this.cfg.backup, messages, metrics, options);
      }
    }
    if (Buffer.byteLength(value) <= 32768) {
      this.cache.delete(key);
      this.cache.set(key, {value, expires: Date.now()+3600000});
      while (this.cache.size > 128) this.cache.delete(this.cache.keys().next().value);
    }
    return value;
  }
  async chatWith(cfg, messages, metrics, options={}) {
    const models = [...new Set([cfg.model, ...(Array.isArray(cfg.models) ? cfg.models : [])].filter(Boolean))];
    const key = model => JSON.stringify([cfg.provider,cfg.base_url,model]);
    const state = model => this.health.get(key(model)) || this.tracker?.db?.modelHealth(key(model)) || {success:0, failure:0, latency:0, streak:0, until:0};
    const available = models.filter(model => state(model).until <= Date.now());
    available.sort((a,b) => (state(a).latency || 0) - (state(b).latency || 0));
    let last;
    for (const model of available) {
      const previous = state(model), start = Date.now();
      let next;
      try {
        const result = await this.chatModel({...cfg, model}, messages, metrics, options);
        const elapsed = Date.now()-start;
        next = {...previous,success:previous.success+1,latency:previous.latency?Math.round(previous.latency*.75+elapsed*.25):elapsed,streak:0,until:0};
        return result;
      } catch (error) {
        last = error;
        if (/Лимит (?:расходов )?ИИ/.test(error.message)) throw error;
        const streak = previous.streak+1;
        next = {...previous,failure:previous.failure+1,streak,until:Date.now()+Math.min(900000,30000*2**Math.min(streak-1,5))};
      } finally {
        if (next) {
          this.health.set(key(model),next);
          try { this.tracker?.db?.saveModelHealth(key(model),next); } catch (error) { console.warn("[MODEL HEALTH]",error.message); }
        }
      }
    }
    throw last || new Error("Нет доступных моделей: проверь настройки или дождись окончания паузы");
  }
  async chatModel(cfg, messages, metrics, options={}) {
    return require("./key_pool").withKeys(cfg,api_key=>this.chatSingleKey({...cfg,api_key},messages,metrics,options));
  }
  async chatSingleKey(cfg, messages, metrics, options={}) {
    if (!cfg.enabled) throw new Error("ИИ отключён");
    if (!cfg.api_key || /^YOUR_/.test(cfg.api_key)) throw new Error("Не задан API-ключ");
    if (!cfg.model || /^YOUR_/.test(cfg.model)) throw new Error("Не задана модель");
    const parameter = cfg.token_parameter || "max_tokens";
    if (!["max_tokens", "max_completion_tokens"].includes(parameter)) throw new Error("Некорректный параметр токенов");
    const body = { model: cfg.model, messages, [parameter]: Math.min(cfg.max_output_tokens || 8192, options.maxOutputTokens || Infinity) };
    if (cfg.temperature !== null && cfg.temperature !== undefined && cfg.temperature !== "") body.temperature = Number(cfg.temperature);
    this.tracker?.checkBudget?.(cfg.provider || "custom", messages, body[parameter]);
    let data;
    try {
      data = (await this.request(completionUrl(cfg.base_url), body, {
        timeout: cfg.timeout_ms || 90000,
        maxRedirects:0,
        maxContentLength:2097152,
        headers: { Authorization: "Bearer " + cfg.api_key, "Content-Type": "application/json" }
      })).data;
    } catch (error) {
      throw Object.assign(new Error("API: " + (error.response?.status ? "HTTP " + error.response.status : "сеть или таймаут") + ". Проверь ключ, модель, баланс и квоту."),{status:error.response?.status});
    }
    this.tracker?.trackLlm(cfg.provider || "custom", cfg.model, "generate", data.usage || { prompt_tokens: Buffer.byteLength(JSON.stringify(messages), 'utf8') + 256, completion_tokens: body[parameter] });
    if(metrics){
      metrics.model=cfg.model;
      const u=data.usage;
      if(u && Number.isFinite(u.prompt_tokens) && Number.isFinite(u.completion_tokens)){
        metrics.input+=u.prompt_tokens;metrics.output+=u.completion_tokens;
        metrics.total+=Number.isFinite(u.total_tokens)?u.total_tokens:u.prompt_tokens+u.completion_tokens;
      }else metrics.known=false;
    }
    const choice = data.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== "stop") throw new Error("Ответ не завершён; увеличь max_output_tokens");
    const result = choice?.message?.content;
    if (typeof result !== "string" || !result.trim()) throw new Error("Пустой ответ модели");
    return result;
  }
}
module.exports = LlmClient;
