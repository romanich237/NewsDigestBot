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
  }
  chat(messages) {
    const task = this.tail.then(() => this.cachedChat(messages));
    this.tail = task.catch(() => {});
    return task;
  }
  async cachedChat(messages) {
    const key = createHash("sha256").update(JSON.stringify(messages)).digest("hex");
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    let value;
    if (this.cfg.backup?.enabled && Date.now() < this.retryAt) {
      value = await this.chatWith(this.cfg.backup, messages);
    } else {
      try {
        value = await this.chatWith(this.cfg, messages);
        this.failures = 0;
        this.retryAt = 0;
      } catch (error) {
        if (!this.cfg.backup?.enabled) throw error;
        if (++this.failures >= 3) this.retryAt = Date.now() + 300000;
        console.warn("[LLM] Переключение на резервную модель");
        value = await this.chatWith(this.cfg.backup, messages);
      }
    }
    if (Buffer.byteLength(value) <= 32768) {
      this.cache.delete(key);
      this.cache.set(key, {value, expires: Date.now()+3600000});
      while (this.cache.size > 128) this.cache.delete(this.cache.keys().next().value);
    }
    return value;
  }
  async chatWith(cfg, messages) {
    const models = [...new Set([cfg.model, ...(Array.isArray(cfg.models) ? cfg.models : [])].filter(Boolean))];
    let last;
    for (const model of models) {
      try { return await this.chatModel({...cfg, model}, messages); }
      catch (error) { last = error; }
    }
    throw last || new Error("Не задана модель");
  }
  async chatModel(cfg, messages) {
    if (!cfg.enabled) throw new Error("ИИ отключён");
    if (!cfg.api_key || /^YOUR_/.test(cfg.api_key)) throw new Error("Не задан API-ключ");
    if (!cfg.model || /^YOUR_/.test(cfg.model)) throw new Error("Не задана модель");
    const parameter = cfg.token_parameter || "max_tokens";
    if (!["max_tokens", "max_completion_tokens"].includes(parameter)) throw new Error("Некорректный параметр токенов");
    const body = { model: cfg.model, messages, [parameter]: cfg.max_output_tokens || 8192 };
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
      throw new Error("API: " + (error.response?.status ? "HTTP " + error.response.status : "сеть или таймаут") + ". Проверь ключ, модель, баланс и квоту.");
    }
    this.tracker?.trackLlm(cfg.provider || "custom", cfg.model, "generate", data.usage || { prompt_tokens: Buffer.byteLength(JSON.stringify(messages), 'utf8') + 256, completion_tokens: body[parameter] });
    const choice = data.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== "stop") throw new Error("Ответ не завершён; увеличь max_output_tokens");
    const result = choice?.message?.content;
    if (typeof result !== "string" || !result.trim()) throw new Error("Пустой ответ модели");
    return result;
  }
}
module.exports = LlmClient;
