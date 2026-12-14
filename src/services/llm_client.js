const axios = require("axios");
const { completionUrl } = require("./llm_config");

class LlmClient {
  constructor(config, tracker) {
    this.cfg = config;
    this.tracker = tracker;
  }
  async chat(messages) {
    const cfg = this.cfg;
    if (!cfg.enabled) throw new Error("ИИ отключён");
    if (!cfg.api_key || /^YOUR_/.test(cfg.api_key)) throw new Error("Не задан API-ключ");
    if (!cfg.model || /^YOUR_/.test(cfg.model)) throw new Error("Не задана модель");
    const parameter = cfg.token_parameter || "max_tokens";
    if (!["max_tokens", "max_completion_tokens"].includes(parameter)) throw new Error("Некорректный параметр токенов");
    const body = { model: cfg.model, messages, [parameter]: cfg.max_output_tokens || 8192 };
    if (cfg.temperature !== null && cfg.temperature !== undefined && cfg.temperature !== "") body.temperature = Number(cfg.temperature);
    let data;
    try {
      data = (await axios.post(completionUrl(cfg.base_url), body, {
        timeout: cfg.timeout_ms || 90000,
        headers: { Authorization: "Bearer " + cfg.api_key, "Content-Type": "application/json" }
      })).data;
    } catch (error) {
      throw new Error("API: " + (error.response?.status ? "HTTP " + error.response.status : "сеть или таймаут") + ". Проверь ключ, модель, баланс и квоту.");
    }
    this.tracker?.trackLlm("custom", cfg.model, "generate", data.usage || {});
    const choice = data.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== "stop") throw new Error("Ответ не завершён; увеличь max_output_tokens");
    const result = choice?.message?.content;
    if (typeof result !== "string" || !result.trim()) throw new Error("Пустой ответ модели");
    return result;
  }
}
module.exports = LlmClient;
