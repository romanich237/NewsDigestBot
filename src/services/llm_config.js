function completionUrl(base) {
  let url;
  try { url = new URL(String(base || '').trim()); } catch { throw new Error('custom.base_url: нужен HTTP(S) URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('custom.base_url: нужен HTTP(S) URL без пароля, query и fragment');
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname.endsWith('/chat/completions')) url.pathname += '/chat/completions';
  return url.toString();
}
function resolveLlm(config, provider = "custom") {
  if (!["custom", "backup_ai"].includes(provider)) throw new Error("Неизвестная модель");
  const cfg = config[provider] || {};
  completionUrl(cfg.base_url);
  if (cfg.token_parameter && !["max_tokens", "max_completion_tokens"].includes(cfg.token_parameter)) throw new Error("custom.token_parameter: max_tokens или max_completion_tokens");
  return { ...cfg, ...(provider === "custom" && config.backup_ai?.enabled ? { backup: resolveLlm(config, "backup_ai") } : {}), provider, enabled: provider === "custom" ? cfg.enabled !== false : cfg.enabled === true };
}
module.exports = { resolveLlm, completionUrl };
