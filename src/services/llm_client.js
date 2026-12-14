const axios = require("axios");
const { completionUrl } = require("./llm_config");

class LlmClient {
  constructor(config, tracker, request = axios.post) {
    this.cfg = config;
    this.tracker = tracker;
    this.request = request;
  }
  async chat(messages) {
    try {
      return await this.chatWith(this.cfg, messages);
    } catch (error) {
      if (!this.cfg.backup?.enabled) throw error;
      console.warn("[LLM] Основная модель недоступна, переключение на резервную: " + error.message);
      try { return await this.chatWith(this.cfg.backup, messages); }
      catch (backupError) { throw new Error("Основная и резервная модели недоступны: " + backupError.message); }
    }
  }
  async chatWith(cfg, messages) {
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
