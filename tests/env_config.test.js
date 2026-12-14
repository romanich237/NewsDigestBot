const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readEnv, readConfig, writeEnv } = require("../src/services/env_config");

test("настройки сохраняются без потери типов и специальных символов", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "news-env-"));
  try {
    const file = path.join(dir, ".env");
    const config = {
      telegram: { bot_token: "key", footer_text: "текст ' \" #\nстрока", targets: [{ chat_id: "-100123", enabled: true }] },
      updates: { autoInstall: false, intervalSeconds: 120 },
      custom: { temperature: null, max_output_tokens: 8192 }
    };
    writeEnv(file, config);
    assert.deepEqual(readEnv(file), config);
    if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("перенос старых настроек сохраняет ключ и не перезаписывает .env", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "news-migration-"));
  try {
    const file = path.join(dir, ".env");
    const legacy = path.join(dir, "config.json");
    fs.writeFileSync(legacy, JSON.stringify({
      ai: { provider: "openai" },
      openai: { api_key: "test-key", model: "test-model", enabled: true },
      telegram: { bot_token: "token" },
      updates: { autoInstall: false, intervalSeconds: 120 }
    }));
    const config = readConfig(file);
    assert.equal(config.custom.api_key, "test-key");
    assert.equal(config.custom.base_url, "https://api.openai.com/v1");
    assert.equal(config.ai.provider, "custom");
    assert.equal(config.openai, undefined);
    assert.equal(fs.existsSync(legacy), true);
    assert.deepEqual(readConfig(file), config);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
