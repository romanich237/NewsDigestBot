const { promisify } = require("util");
const execute = promisify(require("child_process").execFile);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function remoteRevision(root, settings) {
  const repo = settings.repository;
  const branch = settings.branch;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || typeof branch !== "string" || !branch) throw new Error("Некорректные настройки репозитория.");
  const ref = "refs/heads/" + branch;
  const valid = sha => /^[a-f0-9]{40}$/.test(sha || "");
  async function git() {
    const {stdout} = await execute("git", ["-c","http.version=HTTP/1.1","ls-remote","https://github.com/"+repo+".git",ref], {cwd:root,timeout:8000,env:{...process.env,GIT_TERMINAL_PROMPT:"0"}});
    const sha = stdout.trim().split(/\s+/)[0];
    if (!valid(sha)) throw new Error("Ветка не найдена");
    return sha;
  }
  try { return await git(); } catch (error) { console.warn("[UPDATE] Git: проверка не удалась"); }
  let reason = "GitHub недоступен. Проверь подключение сервера к интернету.";
  try {
    const response = await fetch("https://api.github.com/repos/"+repo+"/git/ref/heads/"+branch.split("/").map(encodeURIComponent).join("/"), {
      headers:{"Accept":"application/vnd.github+json","User-Agent":"NewsDigestBot"},
      signal:AbortSignal.timeout(7000),redirect:"error"
    });
    if (response.ok) {
      const data = await response.json();
      if (data.ref === ref && valid(data.object?.sha)) return data.object.sha;
    }
    if (response.status === 404) reason = "Репозиторий или ветка недоступны. Проверь адрес и права доступа GitHub.";
    if ([403,429].includes(response.status)) reason = "GitHub ограничил запросы. Повтори проверку позже.";
  } catch (error) { console.warn("[UPDATE] API: проверка не удалась"); }
  await delay(750);
  try { return await git(); } catch { throw new Error(reason); }
}
module.exports = {remoteRevision};
