function completionUrl(base) {
  let url;
  try { url = new URL(String(base || '').trim()); } catch { throw new Error('custom.base_url: нужен HTTP(S) URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('custom.base_url: нужен HTTP(S) URL без пароля, query и fragment');
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.pathname.endsWith('/chat/completions')) url.pathname += '/chat/completions';
  return url.toString();
}
function resolveLlm(config) {
  const cfg = config.custom || {};
  completionUrl(cfg.base_url);
  if (cfg.token_parameter && !["max_tokens", "max_completion_tokens"].includes(cfg.token_parameter)) throw new Error("custom.token_parameter: max_tokens или max_completion_tokens");
  return { ...cfg, provider: "custom", enabled: cfg.enabled !== false };
}
module.exports = { resolveLlm, completionUrl };
