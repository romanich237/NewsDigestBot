function completionUrl(base) {
  let url;
  try { url = new URL(String(base || '').trim()); } catch { throw new Error('custom.base_url: нужен HTTP(S) URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('custom.base_url: нужен HTTP(S) URL без пароля, query и fragment');
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname.endsWith('/chat/completions')) url.pathname += '/chat/completions';
  return url.toString();
}
function resolveLlm(config, provider = config.ai?.provider || "custom") {
  if (!["custom", "openai", "gemini", "backup_ai"].includes(provider)) throw new Error("Неизвестная модель");
  const cfg = {...config[provider]};
  if(provider==="openai") { cfg.base_url="https://api.openai.com/v1"; cfg.token_parameter="max_completion_tokens"; }
  if(provider==="gemini") { cfg.base_url="https://generativelanguage.googleapis.com/v1beta/openai"; cfg.token_parameter="max_tokens"; }
  completionUrl(cfg.base_url);
  if (cfg.token_parameter && !["max_tokens", "max_completion_tokens"].includes(cfg.token_parameter)) throw new Error("custom.token_parameter: max_tokens или max_completion_tokens");
  return { ...cfg, ...(provider !== "backup_ai" && config.backup_ai?.enabled ? { backup: resolveLlm(config, "backup_ai") } : {}), provider, enabled: provider !== "backup_ai" ? cfg.enabled !== false : cfg.enabled === true };
}
module.exports = { resolveLlm, completionUrl };
