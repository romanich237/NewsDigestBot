const axios = require("axios");
const LlmClient = require("../services/llm_client");
const { resolveLlm } = require("../services/llm_config");

async function testTelegram(token) {
  if (!/^\d{5,}:[a-zA-Z0-9_-]{20,}$/.test(token || ""))
    throw new Error("Токен не похож на токен из BotFather");
  try {
    const response = await axios.get(
      `https://api.telegram.org/bot${token}/getMe`,
      { timeout: 10000 },
    );
    if (!response.data?.ok) throw new Error();
    return { ok: true, username: response.data.result?.username || "" };
  } catch (error) {
    if (error.response?.status === 401 || error.response?.status === 404)
      throw new Error("Telegram отклонил токен");
    throw new Error("Не удалось проверить токен: сеть или Telegram недоступны");
  }
}

async function testLlm(config, selected = "custom") {
  const llm = { ...resolveLlm(config, selected), max_output_tokens: 128, backup: undefined };
  const client = new LlmClient(llm);
  const result = await client.chat([
    { role: "system", content: "Ответь строго JSON без markdown." },
    {
      role: "user",
      content: 'Верни только {"ok":true} для проверки подключения.',
    },
  ]);
  let parsed;
  try {
    parsed = JSON.parse(result);
  } catch {
    throw new Error(`${selected}: сервис ответил, но формат ответа неверный`);
  }
  if (parsed.ok !== true)
    throw new Error(`${selected}: проверочный ответ не подтверждён`);
  return { ok: true, provider: selected, model: llm.model };
}

async function listModels(config, provider) {
  const cfg = resolveLlm(config, provider);
  if (!cfg.api_key || /^YOUR_/.test(cfg.api_key)) throw new Error("Укажи API-ключ");
  const url = new URL(require("../services/llm_config").completionUrl(cfg.base_url));
  url.pathname = url.pathname.replace(/\/chat\/completions$/, "/models");
  let data;
  try {
    data = (await axios.get(url.toString(), {
      timeout: 15000, maxRedirects: 0, maxContentLength: 4194304,
      headers: { Authorization: "Bearer " + cfg.api_key }
    })).data;
  } catch (error) {
    throw new Error("Не удалось получить модели: " + (error.response?.status ? "HTTP " + error.response.status : "сеть или таймаут"));
  }
  if (!Array.isArray(data?.data)) throw new Error("API не поддерживает стандартный список моделей");
  const models = [...new Set(data.data.map(m=>m?.id).filter(m=>typeof m==="string" && m.length>0 && m.length<=256 && !/[\r\n]/.test(m)))].sort();
  return { models };
}
module.exports = { testLlm, testTelegram, listModels };
