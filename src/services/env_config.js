const fs = require("fs");
const path = require("path");
const { parseEnv } = require("util");

function normalizeConfig(config) {
  // Remove obsolete DNS integration from existing configurations.
  if (config.web && typeof config.web === "object") delete config.web.duckdns;
  config.ai = { ...config.ai, provider: ["custom","openai","gemini"].includes(config.ai?.provider)?config.ai.provider:"custom" };
  const sections = new Set(["telegram", "news_sources", "digest", "images", "network", "schedule", "monitoring", "web", "ai", "updates", "custom", "openai", "gemini", "backup_ai", "publication", "setup"]);
  for (const key of Object.keys(config).filter(key => !sections.has(key))) {
    delete config[key];
    if (config.monitoring) {
      delete config.monitoring[key];
      if (config.monitoring.free_limits) delete config.monitoring.free_limits[key];
    }
  }
  if (config.monitoring) {
    for (const key of Object.keys(config.monitoring)) if (!["currency", "custom", "openai", "gemini", "backup_ai", "daily_ai_usd", "monthly_ai_usd", "free_limits"].includes(key)) delete config.monitoring[key];
    if (config.monitoring.free_limits) for (const key of Object.keys(config.monitoring.free_limits)) if (!["newsapi", "gnews", "mediastack", "currents", "custom"].includes(key)) delete config.monitoring.free_limits[key];
  }
  return config;
}

function encodeConfig(config) {
  const lines = ["# NewsDigestBot — настройки (значения в формате JSON)"];
  function visit(value, keys) {
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) {
      for (const [key, child] of Object.entries(value)) visit(child, [...keys, key]);
      return;
    }
    const name = keys.join("__").toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error("Недопустимое имя настройки");
    lines.push(name + "='" + JSON.stringify(value).replace(/'/g, "\\u0027") + "'");
  }
  for (const [key, value] of Object.entries(config)) visit(value, [key]);
  return lines.join("\n") + "\n";
}

function readEnv(file) {
  const config = {};
  for (const [name, raw] of Object.entries(parseEnv(fs.readFileSync(file, "utf8")))) {
    const keys = name.split("__").map(key => key.toLowerCase());
    if (keys[0] === "updates") {
      if (keys[1] === "autoinstall") keys[1] = "autoInstall";
      if (keys[1] === "intervalseconds") keys[1] = "intervalSeconds";
    }
    if (keys.some(key => !key || ["__proto__", "constructor", "prototype"].includes(key))) throw new Error("Недопустимое имя настройки");
    let section = config;
    for (const key of keys.slice(0, -1)) {
      if (!Object.hasOwn(section, key)) section[key] = {};
      if (!section[key] || typeof section[key] !== "object" || Array.isArray(section[key])) throw new Error("Конфликт настроек: " + name);
      section = section[key];
    }
    try { section[keys.at(-1)] = JSON.parse(raw); }
    catch { throw new Error("Некорректное JSON-значение: " + name); }
  }
  return config;
}

function writeEnv(file, config) {
  const temp = file + ".tmp";
  fs.writeFileSync(temp, encodeConfig(config), { mode: 0o600 });
  fs.chmodSync(temp, 0o600);
  fs.renameSync(temp, file);
}

function readConfig(file) {
  if (fs.existsSync(file)) return normalizeConfig(readEnv(file));
  const legacy = path.join(path.dirname(file), "config.json");
  if (!fs.existsSync(legacy)) return {};
  const old = JSON.parse(fs.readFileSync(legacy, "utf8"));
  const provider = old.ai?.provider;
  const source = provider === "google" || provider === "gemini" ? "google_ai" : provider === "chatgpt" ? "openai" : provider;
  if (source && source !== "custom" && old[source]) {
    const previous = old[source];
    old.custom = { ...old.custom, ...previous, base_url: source === "openai" ? "https://api.openai.com/v1" : previous.base_url, token_parameter: source === "openai" ? "max_completion_tokens" : "max_tokens" };
    if (old.monitoring?.[source]) old.monitoring.custom = { ...old.monitoring[source] };
  }
  normalizeConfig(old);
  writeEnv(file, old);
  fs.chmodSync(legacy, 0o600);
  return old;
}

module.exports = { readEnv, readConfig, writeEnv, normalizeConfig, encodeConfig };
