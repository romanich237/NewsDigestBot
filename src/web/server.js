const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const {
  maskSecrets,
  preserveSecrets,
  merge,
  validate,
} = require("../services/configuration");
const { testLlm, testTelegram, listModels } = require("./connection_tests");
const { check } = require("../updater");
const { updateSettings, readJson } = require("../services/auto_updater");
const {
  clientIp,
  digest,
  hashPassword,
  sameOrigin,
  securityHeaders,
  verifyPassword,
} = require("./security");

const PANEL_ROUTES = new Set(["/","/overview","/overview/","/assistant","/assistant/","/publication","/publication/","/telegram","/telegram/","/ai","/ai/","/news","/news/","/digest","/digest/","/images","/images/","/schedule","/schedule/","/updates","/updates/","/monitoring","/monitoring/","/web","/web/"]);
const STATIC_FILES = {
  "/logo.webp": ["logo.webp", "image/webp"],
  "/favicon.svg": ["favicon.svg", "image/svg+xml"],
  "/favicon.ico": ["favicon.svg", "image/svg+xml"],
  "/js/core/state.js": ["js/core/state.js", "text/javascript; charset=utf-8"],
  "/js/core/metadata.js": ["js/core/metadata.js", "text/javascript; charset=utf-8"],
  "/js/core/api.js": ["js/core/api.js", "text/javascript; charset=utf-8"],
  "/js/settings/fields.js": ["js/settings/fields.js", "text/javascript; charset=utf-8"],
  "/js/core/navigation.js": ["js/core/navigation.js", "text/javascript; charset=utf-8"],
  "/js/core/config.js": ["js/core/config.js", "text/javascript; charset=utf-8"],
  "/js/pages/overview.js": ["js/pages/overview.js", "text/javascript; charset=utf-8"],
  "/js/settings/connections.js": ["js/settings/connections.js", "text/javascript; charset=utf-8"],
  "/js/core/auth.js": ["js/core/auth.js", "text/javascript; charset=utf-8"],
  "/js/pages/assistant.js": ["js/pages/assistant.js", "text/javascript; charset=utf-8"],
  "/js/core/bootstrap.js": ["js/core/bootstrap.js", "text/javascript; charset=utf-8"],
  "/js/theme.js": ["js/theme.js", "text/javascript; charset=utf-8"],
  "/js/panel-fields.js": ["js/panel-fields.js", "text/javascript; charset=utf-8"],
  "/js/panel-editor.js": ["js/panel-editor.js", "text/javascript; charset=utf-8"],
  "/css/style.css": ["css/style.css", "text/css; charset=utf-8"],
  "/css/components.css": ["css/components.css", "text/css; charset=utf-8"],
  "/css/theme.css": ["css/theme.css", "text/css; charset=utf-8"],
  "/css/navigation.css": ["css/navigation.css", "text/css; charset=utf-8"],
  "/css/auth.css": ["css/auth.css", "text/css; charset=utf-8"],
  "/css/overview.css": ["css/overview.css", "text/css; charset=utf-8"],
  "/css/assistant.css": ["css/assistant.css", "text/css; charset=utf-8"],
  "/css/settings.css": ["css/settings.css", "text/css; charset=utf-8"],
  "/css/responsive.css": ["css/responsive.css", "text/css; charset=utf-8"],
  "/css/editor.css": ["css/editor.css", "text/css; charset=utf-8"],
};

function createWebServer(context) {
  const { config, apply, status, runNow, report, twoFactor, botUsername, notifyLogin } = context;
  const root = context.root || path.resolve(__dirname, "../..");
  const publicDir = path.join(root, "public/panel");
  const assistantHistory=require("../assistant/history").createHistory(root);
  let assistantBusy=false;
  const sessionFile = path.join(root, "data", "web-sessions.json");
  const sessions = new Map();
  try {
    const saved = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
    if (Array.isArray(saved)) {
      for (const entry of saved.slice(-100)) {
        if (!Array.isArray(entry)) continue;
        const [key, value] = entry;
        if (/^[a-f0-9]{64}$/.test(key) && value &&
            Number.isFinite(value.until) && value.until > Date.now() &&
            /^[a-f0-9]{48}$/.test(value.csrf) &&
            /^[a-f0-9]{64}$/.test(value.password)) sessions.set(key, value);
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("[SESSION]", error.message);
  }
  sessions.persist = () => {
    const temporary = sessionFile + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    try {
      fs.mkdirSync(path.dirname(sessionFile), {recursive:true, mode:0o700});
      fs.writeFileSync(temporary, JSON.stringify([...sessions]), {mode:0o600, flag:"wx"});
      fs.renameSync(temporary, sessionFile);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch {}
      throw error;
    }
  };
  const attempts = new Map();
  const tests = new Map();
  const limits=new Map();
  let loginActive=0;
  let publicationJob = null;
  let updateCheck = null;
  let lastUpdateCheck = 0;
  let lastAlert=0;
  const knownIpFile = path.join(root, "data", "login-ips.json");
  const knownIps = new Set();
  try {
    const saved = JSON.parse(fs.readFileSync(knownIpFile, "utf8"));
    if (Array.isArray(saved)) for (const ip of saved.slice(-10000)) if (typeof ip === "string") knownIps.add(ip);
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("[LOGIN IP]", error.message);
  }
  function loginTime() {
    const timezone = config.schedule?.timezone || "Europe/Moscow";
    let formatter;
    try {
      formatter = new Intl.DateTimeFormat("ru-RU", {timeZone:timezone,day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"});
    } catch {
      formatter = new Intl.DateTimeFormat("ru-RU", {timeZone:"UTC",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"});
    }
    const parts = Object.fromEntries(formatter.formatToParts(new Date()).map(p=>[p.type,p.value]));
    return parts.day+"."+parts.month+"."+parts.year+" "+parts.hour+":"+parts.minute+":"+parts.second+" ("+parts.timeZoneName+")";
  }
  function notify(req,event,suspicious=false) {
    if (!config.web.login_notifications || !notifyLogin) return;
    const ip = clientIp(req);
    const success = event === "Успешный вход в панель" || event === "Успешный вход с 2FA";
    if (success) {
      if (knownIps.has(ip)) return;
      knownIps.add(ip);
      if (knownIps.size > 10000) knownIps.delete(knownIps.values().next().value);
      try {
        fs.mkdirSync(path.dirname(knownIpFile), {recursive:true,mode:0o700});
        const temporary = knownIpFile + ".tmp";
        fs.writeFileSync(temporary, JSON.stringify([...knownIps]), {mode:0o600});
        fs.renameSync(temporary, knownIpFile);
      } catch (error) { console.warn("[LOGIN IP]", error.message); }
      event = "Успешный вход с нового IP" + (event.includes("2FA") ? " (с двухфакторной защитой)" : "");
    }
    if (suspicious && Date.now()-lastAlert<60000) return;
    if (suspicious) lastAlert=Date.now();
    Promise.resolve(notifyLogin(event+"\nIP: "+ip+"\nВремя: "+loginTime())).catch(()=>{});
  }
  function rate(key,max,ms){const now=Date.now();for(const [k,v] of limits)if(v.until<=now)limits.delete(k);if(!limits.has(key)&&limits.size>=2000)return false;const v=limits.get(key)||{count:0,until:now+ms};if(v.count>=max)return false;v.count++;limits.set(key,v);return true;}

  function revision() {
    return crypto
      .createHash("sha256")
      .update(JSON.stringify(config))
      .digest("hex");
  }

  function settings() {
    const secrets = [];
    return {
      config: maskSecrets(config, secrets),
      secrets,
      revision: revision(),
      status: status(),
    };
  }

  return http.createServer({requestTimeout:30000,headersTimeout:10000,maxHeaderSize:16384}, async (req, res) => {
    const send = (
      code,
      data,
      type = "application/json; charset=utf-8",
      extra = {},
    ) => {
      if(res.destroyed||res.headersSent)return;
      res.writeHead(code, {
        ...securityHeaders(req),
        "Content-Type": type,
        ...extra,
      });
      res.end(
        type.startsWith("application/json") ? JSON.stringify(data) : data,
      );
    };

    try {
      const url = new URL(req.url, "http://localhost");
      if(req.method==="GET"&&PANEL_ROUTES.has(url.pathname)){
        const read=name=>fs.readFileSync(path.join(publicDir,"html",name),"utf8");
        const html=read("index.html").replace("<!-- AUTH -->",()=>read("auth.html")).replace("<!-- OVERVIEW -->",()=>read("overview.html"));
        return send(200,html,"text/html; charset=utf-8");
      }
      if (req.method === "GET" && Object.hasOwn(STATIC_FILES,url.pathname)) {
        const [file, type] = STATIC_FILES[url.pathname];
        return send(200, fs.readFileSync(path.join(publicDir, file)), type);
      }
      if (req.method === "POST" && !sameOrigin(req))
        return send(403, { error: "Запрос с другого сайта запрещён" });
      if(!rate("ip:"+clientIp(req),180,60000))return send(429,{error:"Слишком много запросов"});
      if(req.method==="POST"&&!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"]||""))return send(415,{error:"Требуется JSON"});
      if (url.pathname === "/api/login" && req.method === "POST") {
        if(loginActive>=2||!rate("login:"+clientIp(req),8,900000)){notify(req,"Подозрительные попытки входа",true);return send(429,{error:"Повтори вход позже"});}
        loginActive++;
        try{return await login(req,send,config,sessions,attempts,twoFactor,botUsername,notify);}finally{loginActive--;}
      }

      if(url.pathname==="/api/login/confirm"&&req.method==="POST"){
        const browser=/(?:^|;\s*)news_pending=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||"")?.[1];
        const state=twoFactor.poll(browser);
        if(state==="approved"){notify(req,"Успешный вход с 2FA");return issueSession(req,send,config,sessions);}
        if(state==="denied")notify(req,"Вход отклонён в Telegram",true);
        return send(200,{state});
      }
      const token = cookie(req);
      const sessionKey=token&&digest(token).toString('hex');
      const session = sessions.get(sessionKey);
      if (
        !session ||
        session.until < Date.now() ||
        session.password !== digest(JSON.stringify([config.web.password,config.web.telegram_2fa,config.telegram.allowed_user_ids,config.telegram.bot_token])).toString("hex")
      ) {
        if (token && sessions.delete(sessionKey)) sessions.persist();
        return send(401, { error: "Войди в панель" });
      }
      if (req.method === "POST" && req.headers["x-csrf-token"] !== session.csrf)
        return send(403, { error: "Обнови страницу и повтори действие" });

      if (url.pathname === "/api/logout" && req.method === "POST") {
        sessions.delete(sessionKey);
        sessions.persist();
        return send(200, { ok: true }, undefined, {
          "Set-Cookie":
            "news_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        });
      }
      if (url.pathname === "/api/assistant/history" && req.method === "GET")
        return send(200,{history:assistantHistory.read()});
      if (url.pathname === "/api/assistant/history/clear" && req.method === "POST") {
        if(assistantBusy)return send(409,{error:"Дождись ответа ассистента"});
        assistantHistory.clear();
        return send(200,{ok:true});
      }
      if (url.pathname === "/api/assistant" && req.method === "POST") {
        if(assistantBusy)return send(409,{error:"Ассистент уже отвечает"});
        assistantBusy=true;
        try {
        rateLimitTest(tests, token);
        const data = await body(req);
        if (data.revision !== revision()) return send(409,{error:"Настройки изменились. Обнови страницу."});
        const result = await require("../assistant/agent").propose(config,context.assistantLlm?.(),data.message,assistantHistory.read().slice(-4));
        const next=structuredClone(config);
        for(const change of result.changes) {
          const keys=change.path.split(".");
          let target=next;
          for(const key of keys.slice(0,-1))target=target[key];
          target[keys.at(-1)]=change.value;
        }
        const errors=validate(next,false);
        if(errors.length)return send(400,{error:"Предложение ИИ не прошло проверку",errors});
        assistantHistory.append({role:"user",content:data.message},{role:"assistant",content:result.reply,metrics:result.metrics});
        return send(200,result);
        } finally { assistantBusy=false; }
      }
      if (url.pathname === "/api/config" && req.method === "GET")
        return send(200, { ...settings(), csrf: session.csrf });
      if (url.pathname === "/api/config" && req.method === "POST") {
        const data = await body(req);
        if (
          !data.config ||
          typeof data.config !== "object" ||
          Array.isArray(data.config)
        )
          return send(400, { error: "Некорректная конфигурация" });
        if (data.revision !== revision())
          return send(409, {
            error: "Настройки изменены в другой вкладке. Обнови страницу.",
          });
        const next = merge(config, preserveSecrets(config, data.config));
        if (
          next.web.password &&
          !String(next.web.password).startsWith("scrypt$")
        )
          next.web.password = hashPassword(next.web.password);
        next.web = {
          ...next.web,
          enabled: true,
          host: config.web.host,
          port: config.web.port,
          domain: config.web.domain,
          auto_ssl: config.web.auto_ssl,
          random_port: config.web.random_port,
        };
        next.setup = {
          completed:
            typeof data.activate === "boolean"
              ? data.activate
              : config.setup?.completed === true,
        };
        const errors = validate(next, data.activate === true);
        if (errors.length)
          return send(400, { error: "Проверь поля настроек", errors });
        if (data.activate === true && config.setup?.completed !== true) {
          rateLimitTest(tests, token);
          await testTelegram(next.telegram.bot_token);
          await testLlm(next, next.ai.provider);
        }
        const previousPassword = session.password;
        const oldPanelPassword = config.web.password;
        const initialSetup = config.setup?.completed !== true;
        const result = await apply(next);
        const fingerprint = digest(JSON.stringify([config.web.password,config.web.telegram_2fa,config.telegram.allowed_user_ids,config.telegram.bot_token])).toString("hex");
        const reauth = fingerprint !== previousPassword;
        if (reauth) {
          if (initialSetup && !config.web.telegram_2fa && config.web.password === oldPanelPassword) session.password = fingerprint;
          for (const [key, value] of sessions) if (value.password !== fingerprint) sessions.delete(key);
          sessions.persist();
        }
        const message =
          data.activate === true
            ? "Настройки сохранены и применены."
            : data.activate === false
              ? "Черновик сохранён. Автопубликация выключена."
              : "Черновик сохранён автоматически.";
        return send(200, {
          ok: true,
          status: result,
          reauth: reauth && session.password !== fingerprint,
          message,
          revision: revision(),
        });
      }
      if (url.pathname === "/api/telegram-channel-title" && req.method === "POST") {
        const data = await body(req, 4096);
        const source = require("../services/telegram_source");
        const channel = source.normalizeChannel(data.channel);
        const title = await source.channelTitle(channel);
        return send(200,{title});
      }
      if (url.pathname === "/api/test/emoji-pack" && req.method === "POST") {
        rateLimitTest(tests, token);
        const data = await body(req);
        const next = preserveSecrets(config,data.config||{});
        const name = String(data.pack||"").trim().replace(/^https:\/\/t\.me\/addemoji\//i,"");
        if(!/^[a-zA-Z0-9_]{1,64}$/.test(name))throw new Error("Укажи название или ссылку t.me/addemoji/...");
        const botToken=next.telegram?.bot_token;
        if(!botToken)throw new Error("Укажи токен Telegram-бота");
        let pack;
        try{pack=(await require("axios").get("https://api.telegram.org/bot"+botToken+"/getStickerSet",{params:{name},timeout:12000,maxRedirects:0})).data.result;}catch{throw new Error("Не удалось загрузить набор эмодзи");}
        if(pack?.sticker_type!=="custom_emoji")throw new Error("Нужен набор премиум-эмодзи, а не стикеров");
        return send(200,{title:pack.title,rows:pack.stickers.filter(x=>x.custom_emoji_id&&x.emoji).map(x=>x.custom_emoji_id+"|"+x.emoji).slice(0,200)});
      }
      if (url.pathname === "/api/test/telegram-channel" && req.method === "POST") {
        rateLimitTest(tests, token);
        const data = await body(req, 16 * 1024);
        const next = preserveSecrets(config, data.config || {});
        const result = await require("../services/telegram_source").inspectChannel(data.channel,next.telegram?.bot_token);
        return send(200,result);
      }
      if (url.pathname === "/api/test/telegram" && req.method === "POST") {
        rateLimitTest(tests, token);
        const data = await body(req, 16 * 1024);
        const next = preserveSecrets(config, data.config || {});
        return send(200, await testTelegram(next.telegram?.bot_token));
      }
      if (url.pathname === "/api/test/models" && req.method === "POST") {
        rateLimitTest(tests, token);
        const data = await body(req);
        const next = merge(config, preserveSecrets(config, data.config || {}));
        return send(200, await listModels(next, data.provider || next.ai.provider));
      }
      if (url.pathname === "/api/test/llm" && req.method === "POST") {
        rateLimitTest(tests, token);
        const data = await body(req);
        const next = merge(config, preserveSecrets(config, data.config || {}));
        return send(200, await testLlm(next, data.provider || next.ai.provider));
      }
      if (url.pathname === "/api/run" && req.method === "POST") {
        if (config.setup?.completed !== true) return send(403, {error:"Сначала заверши первоначальную настройку"});
        if (publicationJob?.state === "running" || status().busy) return send(409, {error:"Выпуск уже готовится"});
        if (!status().ready) return send(409, {error:"Бот не запущен"});
        if (!config.telegram.targets.some(t => t.enabled !== false)) return send(400, {error:"Нет активных получателей"});
        const job = {id:crypto.randomBytes(16).toString("hex"),state:"running",startedAt:new Date().toISOString()};
        publicationJob = job;
        Promise.resolve().then(runNow).then(sent => {
          job.state = "done";
          job.sent = sent;
        }).catch(error => {
          job.state = "failed";
          job.error = error.message || "Ошибка публикации";
          console.error("[WEB PUBLICATION]", job.error);
        });
        return send(202, {ok:true,job});
      }
      if (url.pathname === "/api/run/status" && req.method === "GET") {
        return send(200, {job:publicationJob});
      }
      if (url.pathname === "/api/update/check" && req.method === "POST") {
        if (updateCheck) return send(409, {error:"Проверка уже выполняется"});
        if (Date.now() - lastUpdateCheck < 15000) return send(429, {error:"Повтори проверку через 15 секунд"});
        lastUpdateCheck = Date.now();
        updateCheck = check(root, updateSettings(config), true);
        try {
          await updateCheck;
          const result = readJson(path.join(root, ".updates/status.json"), {});
          return send(200, {...result, installing: false});
        } finally { updateCheck = null; }
      }
      if (url.pathname === "/api/state" && req.method === "GET") {
        let updates = {};
        try {
          updates = JSON.parse(
            fs.readFileSync(path.join(root, ".updates/status.json"), "utf8"),
          );
        } catch {}
        return send(200, {
          ...status(),
          publicationJob,
          report: report().replace(/<[^>]+>/g, ""),
          apiStatistics: context.apiStatistics?.(),
          updates,
          targets: config.telegram.targets.filter(
            (target) => target.enabled !== false,
          ).length,
        });
      }
      send(404, { error: "Страница не найдена" });
    } catch (error) {
      send(error.status || 400, { error: error.message || "Ошибка запроса" });
    }
  });
}

async function login(req, send, config, sessions, attempts, twoFactor, botUsername, notify) {
  const ip = clientIp(req);
  const now = Date.now();
  for (const [key, value] of attempts)
    if (value.until < now) attempts.delete(key);
  const attempt = attempts.get(ip) || { count: 0, until: now + 15 * 60000 };
  if (attempt.count >= 8)
    return send(429, {
      error: "Слишком много попыток. Повтори через 15 минут.",
    });
  const data = await body(req, 8 * 1024);
  if (
    !config.web.password ||
    !(await verifyPassword(data.password, config.web.password))
  ) {
    if (attempts.size < 1000 || attempts.has(ip))
      attempts.set(ip, { ...attempt, count: attempt.count + 1 });
    if(attempt.count>=2)notify(req,"Несколько неверных паролей",true);
    return send(401, { error: "Неверный пароль" });
  }
  attempts.delete(ip);
  if(config.web.telegram_2fa){
    if(!config.telegram.allowed_user_ids?.length)return send(503,{error:"Не настроены администраторы 2FA"});
    const username=await botUsername();
    if(!/^[A-Za-z0-9_]{5,32}$/.test(username))throw new Error("Бот недоступен");
    const challenge=twoFactor.create();
    const secure=secureRequest(req)?"; Secure":"";
    return send(200,{pending:true,link:"https://t.me/"+username+"?start=auth_"+challenge.link,code:challenge.code},undefined,{"Set-Cookie":"news_pending="+challenge.browser+"; HttpOnly; SameSite=Strict; Path=/api/login/confirm; Max-Age=300"+secure});
  }
  notify(req,"Успешный вход в панель");
  return issueSession(req,send,config,sessions);
}
function secureRequest(req){return !!req.socket.encrypted||(["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress)&&req.headers["x-forwarded-proto"]==="https");}
function issueSession(req,send,config,sessions){
  const now=Date.now();
  for (const [key, value] of sessions)
    if (value.until < now) sessions.delete(key);
  if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
  const token = crypto.randomBytes(32).toString("hex");
  const csrf = crypto.randomBytes(24).toString("hex");
  sessions.set(digest(token).toString('hex'), {
    until: now + 12 * 3600000,
    csrf,
    password: digest(JSON.stringify([config.web.password,config.web.telegram_2fa,config.telegram.allowed_user_ids,config.telegram.bot_token])).toString("hex"),
  });
  sessions.persist();
  const secure =
    secureRequest(req);
  return send(200, { ok: true, csrf }, undefined, {
    "Set-Cookie": [`news_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure ? "; Secure" : ""}`, "news_pending=; HttpOnly; SameSite=Strict; Path=/api/login/confirm; Max-Age=0"+(secure?"; Secure":"")],
  });
}

function cookie(req) {
  return /(?:^|;\s*)news_session=([a-f0-9]{64})(?:;|$)/.exec(
    req.headers.cookie || "",
  )?.[1];
}

function rateLimitTest(tests, token) {
  const now = Date.now();
  for(const [key,times] of tests)if(!times.some(t=>now-t<60000))tests.delete(key);
  const recent = (tests.get(token) || []).filter((time) => now - time < 60000);
  if (recent.length >= 6) {
    const error = new Error("Слишком много проверок. Подожди минуту.");
    error.status = 429;
    throw error;
  }
  recent.push(now);
  tests.set(token, recent);
}

function body(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let text = "";
    req.on("data", (chunk) => {
      text += chunk;
      if (Buffer.byteLength(text) > limit) {
        const error = new Error("Слишком большой запрос");
        error.status = 413;
        reject(error);
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        const data=JSON.parse(text||"{}");
        if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Требуется JSON-объект");
        resolve(data);
      } catch {
        reject(new Error("Некорректный JSON"));
      }
    });
    req.on("error", reject);
  });
}

module.exports = { createWebServer };
