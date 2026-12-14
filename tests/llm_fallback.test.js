const test = require("node:test");
const assert = require("node:assert/strict");
const LlmClient = require("../src/services/llm_client");
const { resolveLlm } = require("../src/services/llm_config");
const config = { custom: {enabled:true, base_url:"https://primary.example/v1", api_key:"primary-key", model:"primary"}, backup_ai:{enabled:true, base_url:"https://backup.example/v1", api_key:"backup-key", model:"backup"} };
const success = {data:{choices:[{finish_reason:"stop", message:{content:"ok"}}]}};
test("fallback uses separate model and credentials", async () => {
  const calls = [];
  const client = new LlmClient(resolveLlm(config), null, async (url, body, options) => {
    calls.push([body.model, options.headers.Authorization]);
    if (body.model === "primary") throw new Error("network");
    return success;
  });
  assert.equal(await client.chat([]), "ok");
  assert.deepEqual(calls, [["primary","Bearer primary-key"],["backup","Bearer backup-key"]]);
});
test("primary success does not call backup", async () => {
  let calls = 0;
  const client = new LlmClient(resolveLlm(config), null, async () => { calls++; return success; });
  assert.equal(await client.chat([]), "ok");
  assert.equal(calls, 1);
});
test("disabled backup does not run", async () => {
  const client = new LlmClient(resolveLlm({...config, backup_ai:{enabled:false}}), null, async () => {throw new Error("network");});
  await assert.rejects(client.chat([]), /API/);
});
