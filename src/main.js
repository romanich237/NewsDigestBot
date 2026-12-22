const path = require("path");
const fs = require("fs");
const ROOT = path.resolve(__dirname, "..");
fs.mkdirSync(path.join(ROOT, "logs"), { recursive: true });
const { AutoUpdater, recoverUpdate, readJson, writeJson } = require("./services/auto_updater");
recoverUpdate(ROOT);
const cron = require("node-cron");
const { jaccard } = require("./utils");
const AppDatabase = require("./database/db");
const { SocialPublisher } = require("./services/social_publisher");
const ApiTracker = require("./services/api_tracker");
const NewsFetcher = require("./services/news_fetcher");
const LlmClient = require("./services/llm_client");
const DigestGenerator = require("./services/digest_generator");
const TelegramSender = require("./bot/telegram_sender");
const { PublicationPacer, quietNow } = require("./services/publication_pacer");
const buildApiReport = require("./bot/api_report");
const { resolveLlm } = require("./services/llm_config");
const {
  prepareConfig,
  validate,
  saveConfig,
} = require("./services/configuration");
const { hashPassword } = require("./web/security");
const { readEnv, readConfig, writeEnv } = require("./services/env_config");
const configFile = path.join(ROOT, ".env");
const config = prepareConfig(require("./services/default_config")(), readConfig(configFile));
if (!fs.existsSync(configFile)) writeEnv(configFile, config);
if (
  config.web?.password &&
  !/^(?:CHANGE_ME|scrypt\$)/.test(config.web.password)
) {
  config.web.password = hashPassword(config.web.password);
  saveConfig(configFile, config);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--validate") || args.has("--validate-install")) {
    const errors = validate(
      config,
      args.has("--validate") ||
        config.setup?.completed !== false ||
        !config.web.enabled,
    );
    if (!errors.length && args.has("--validate-install")) {
      try {
        const sqlite = new (require("better-sqlite3"))(":memory:");
        try { sqlite.prepare("SELECT 1").get(); } finally { sqlite.close(); }
      } catch (error) { errors.push("SQLite не работает: " + error.message); }
    }
    if (errors.length) console.error(errors.join("\n"));
    else console.log("Конфигурация бота корректна");
    process.exitCode = errors.length ? 1 : 0;
    return;
  }
  const db = new AppDatabase(path.join(ROOT, "data.db"));
  const serverStats = require("./services/server_stats").createServerStats(ROOT);
  db.cleanup(config.digest.memory_days || 30);
  const maintenance=setInterval(()=>{try{db.cleanup(config.digest.memory_days||30)}catch(e){console.error('[DB]',e.message)}},3600000);
  maintenance.unref();
  const twoFactor = new (require('./web/two_factor'))(config);
  let tracker, fetcher, generator, telegram, timer, cronTask, updater;
  let activeRuns = 0,
    manualBusy = false,
    paused = false,
    applying = false,
    lastError = "",
    ready = false,
    shutting = false,
    restarting = false,
    checkingUpdate = false;
  function clearSchedule() {
    clearTimeout(timer);
    if (cronTask) {
      cronTask.stop();
      cronTask.destroy();
      cronTask = null;
    }
  }
  async function stopBot() {
    clearSchedule();
    ready = false;
    if (telegram) {
      await telegram.stop();
      telegram = null;
    }
  }
  function targetIds() {
    return config.telegram.targets
      .filter((t) => t.enabled !== false)
      .map((t) => String(t.chat_id));
  }
  function report() {
    return tracker
      ? buildApiReport(config, tracker)
      : "Статистика станет доступна после настройки бота.";
  }
  const pendingRestartFile=path.join(ROOT,".updates","pending-restart.json");
  let restartTimer=null,restartWatch=null;
  let restartNotice=readJson(pendingRestartFile);
  function pendingRestart(){return readJson(pendingRestartFile);}
  function restartQueued(){return pendingRestart()?.phase==="queued";}
  function savePendingRestart(record){writeJson(pendingRestartFile,record);}
  function removePendingRestart(){try{fs.unlinkSync(pendingRestartFile);}catch(error){if(error.code!=="ENOENT")throw error;}}
  function updateInProgress(){
    const dir=path.join(ROOT,".updates");
    const worker=readJson(path.join(dir,"worker-state.json"));
    const workerBusy=["checking","preparing","draining","installing","restarting"].includes(worker?.phase)&&Date.now()-Date.parse(worker.updatedAt||0)<30*60*1000;
    return paused||workerBusy||fs.existsSync(path.join(dir,"control.json"))||fs.existsSync(path.join(dir,"transaction.json"));
  }
  async function maybeRunPendingRestart(notify=true){
    const request=pendingRestart();
    if(!request||request.phase!=="queued"||restarting||shutting)return;
    if(activeRuns||applying||telegram?.hasPendingPreviews?.())return;
    if(updateInProgress()){
      request.phase="update";request.updatedAt=new Date().toISOString();savePendingRestart(request);return;
    }
    if(!process.env.INVOCATION_ID&&process.env.pm_id===undefined)return;
    restarting=true;
    clearSchedule();
    updater?.stop();
    request.phase="restarting";request.updatedAt=new Date().toISOString();savePendingRestart(request);
    if(notify&&request.chatId&&telegram?.bot?.telegram){
      await telegram.bot.telegram.sendMessage(request.chatId,"✅ Публикация завершена. Сохранённый запрос на перезапуск выполняется.").catch(()=>{});
    }
    restartTimer=setTimeout(()=>process.kill(process.pid,"SIGTERM"),3000);
  }
  async function finishRestartNotice(activeBot){
    if(telegram!==activeBot||!ready)return;
    const request=pendingRestart();
    if(!request||!["restarting","update"].includes(request.phase))return;
    const message=request.phase==="update"
      ?"✅ Отложенный перезапуск выполнен. NewsDigestBot снова в сети."
      :"✅ Отложенный перезапуск выполнен. NewsDigestBot снова в сети.";
    if(!request.chatId){removePendingRestart();restartNotice=null;return;}
    try{
      await activeBot.bot.telegram.sendMessage(request.chatId,message);
      if(pendingRestart()?.id===request.id)removePendingRestart();
      restartNotice=null;
    }catch(error){console.warn("[RESTART NOTICE]",error.response?.error_code||error.message);}
  }
  function status() {
    return {
      ready,
      server: serverStats.get(),
      busy: activeRuns > 0,
      setup: !config.setup?.completed,
      error: lastError,
      version: require("../package.json").version,
    };
  }
  async function runAndSend(chatId) {
    if (config.telegram.posting_enabled === false)
      throw new Error("Публикации в Telegram выключены в настройках.");
    if (restartQueued()) throw new Error("Перезапуск уже запланирован. Новые публикации временно приостановлены.");
    if (!ready)
      throw new Error("Сначала заверши настройку и включи бота в панели.");
    if (paused || applying || restarting)
      throw new Error(
        "Идёт обновление или применение настроек. Попробуй позже.",
      );
    if (activeRuns)
      throw new Error("Выпуск уже готовится. Дождись завершения.");
    activeRuns++;
    try {
      const social = new SocialPublisher(db,config);
      await social.drain(()=>paused||shutting);
      const all = await fetcher.fetchAll();
      const fresh=db.filterUnpublished(all,config.digest.dedup_similarity||0.86,jaccard,config.digest.memory_days||30);
      const assessed=await require("./services/event_intelligence").assess(await fetcher.enrichArticles(fresh),db.eventHistory(chatId),generator.llm,config.digest);
      const items = await generator.generate(assessed);
      if(config.digest.importance_enabled!==false||config.digest.interest_enabled!==false)items.sort((a,b)=>(b.item.editorialScore||b.item.importance||0)-(a.item.editorialScore||a.item.importance||0));
      if (!items.length) throw new Error("Новых подходящих новостей нет.");
      social.enqueue(items);
      await social.drain(()=>paused||shutting);
      let sent = 0;
      await telegram.sendDigest(items, chatId, (published,message) => {
        for(const entry of published)db.rememberEvent(chatId,entry,message?.message_id);
        sent++;
        db.addPublished(published.map((item) => ({
          title: item.item.title,
          url: item.item.url,
          published_at: new Date().toISOString(),
        })));
      });
      return sent;
    } finally {
      activeRuns--;
      await maybeRunPendingRestart();
    }
  }
  function manualChannels() {
    return [...new Set(config.telegram.targets
      .filter(t => t.enabled !== false && t.type === "channel")
      .map(t => String(t.chat_id)))];
  }
  async function previewOne(channel, manualText) {
    if (restartQueued()) throw new Error("Перезапуск уже запланирован. Заверши текущий предпросмотр.");
    if (!ready || !generator) throw new Error("Бот не подключён. Проверь настройки и состояние сервиса.");
    if (paused || applying || shutting || restarting) throw new Error("Сервис обновляется или применяет настройки.");
    if (manualBusy) throw new Error("Ручная новость уже обрабатывается.");
    manualBusy=true;
    activeRuns++;
    try {
      const manualGenerator=new DigestGenerator(config,generator.llm);
      if(manualText) {
        const title=Array.from(manualText.split(/\n/).find(x=>x.trim())||manualText).slice(0,160).join('');
        const item={title,description:manualText,source:'Ручная новость',sourceType:'telegram',url:'manual:'+require('crypto').createHash('sha256').update(manualText).digest('hex'),publishedAt:new Date().toISOString()};
        const links=[...new Set(manualText.match(/https:\/\/[^\s<>"']+/giu)||[])].slice(0,3).map(url=>url.replace(/[),.!?;]+$/u,""));
        const articles=[];
        for(const url of links){
          try {
            let image;
            const text=await require("./services/article_parser").fetchArticle(url,{timeout_ms:10000,max_chars:10000},meta=>{image=meta.image;});
            if(text){articles.push({url,text});if(image&&!item.originalImage)item.originalImage=image;}
          }catch(error){console.warn("[MANUAL ARTICLE]",error.message);}
        }
        if(links.length&&!articles.length&&!manualText.replace(/https?:\/\/[^\s<>"']+/giu,"").trim())throw new Error("Не удалось прочитать статью. Отправь её текст вручную.");
        item.articles=articles;
        if(articles.length){
          item.url=articles[0].url;
          item.source=new URL(item.url).hostname;
          item.sourceType="web";
          item.description=manualText+"\n\n"+articles.map(a=>a.url+"\n"+a.text).join("\n\n");
        }
        const entry=await manualGenerator.fitEntry(await manualGenerator.generateManual(item),{manual:true});
        if(!entry)throw new Error(manualGenerator.lastFitError==="review"?"Новость не прошла редакционную проверку. Проверь ограничения аудитории и доступность ИИ.":"Не удалось уложить новость в лимит символов с учётом подписи. Попробуй увеличить лимит в панели.");
        const image=await new (require("./services/image_provider").ImageProvider)(config).find(entry);
        if(image)entry.autoImage=image;
        return entry;
      }
      const all = channel
        ? (await fetcher.fetchTelegram(channel)).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))
        : await fetcher.fetchAll(true);
      if(channel&&!all.length)throw new Error("Не удалось получить текстовые публикации из канала. Проверь, что канал публичный и в нём есть доступные текстовые посты.");
      const fresh = channel
        ? db.filterChannelUnseen(all,config.digest.memory_days||30)
        : db.filterUnpublished(all,config.digest.dedup_similarity||0.86,jaccard,config.digest.memory_days||30,true);
      console.log("[TG MANUAL]"+(channel?" @"+channel:"")+" Получено: "+all.length+"; ещё не показано: "+fresh.length);
      if (!fresh.length) throw new Error(channel
        ? "Последние публикации этого канала уже показывались или публиковались. Попробуй позже, когда появятся новые посты."
        : "Новых непоказанных новостей пока нет. Попробуй позже.");
      manualGenerator.calls=0;
      const candidates=await fetcher.enrichArticles(fresh.slice(0,3));
      if (!candidates.length) throw new Error("Не удалось получить новость.");
      for (const item of candidates) {
        const entry=await manualGenerator.fitEntry(await manualGenerator.generateOne(item));
        if (!entry) continue;
        db.rememberPreview(entry.item);
        return entry;
      }
      throw new Error("Не удалось подготовить новость из доступных материалов: проверь лимит символов, подпись, редакционные ограничения и доступность ИИ.");
    } finally { manualBusy=false; activeRuns--; await maybeRunPendingRestart(); }
  }
  async function publishPreview(entry) {
    if (config.telegram.posting_enabled === false)
      throw new Error("Публикации в Telegram выключены в настройках.");
    if (!ready || paused || applying || shutting || restarting)
      throw new Error("Сервис не подключён или обновляется.");
    if(manualBusy)throw new Error("Ручная операция уже выполняется.");
    const channels = manualChannels();
    if (!channels.length) throw new Error("Нет включённых Telegram-каналов.");
    if (db.hasPublished(entry.item, config.digest.dedup_similarity || 0.86, jaccard))
      throw new Error("Эта новость уже опубликована.");
    manualBusy=true;
    activeRuns++;
    let sent = 0;
    const failures = [];
    try {
      for (const id of channels) {
        try {
          const html = telegram.formatSingle(entry, 1, id);
          // Explicit approval publishes immediately, without the scheduled delay.
          const post=await require("./services/interactive").appendInteractive(telegram.bot.telegram,id,html,entry,config);
          const message=await require("./services/manual_post").sendManual(telegram.bot.telegram,id,post,entry,config);
          db.rememberEvent(id,entry,message?.message_id);
          sent++;
        } catch (error) { failures.push(id); console.error("[MANUAL PUBLISH]", error.message); }
      }
      if (sent) db.addPublished([{title:entry.item.title,url:entry.item.url,published_at:new Date().toISOString()}]);
      if (!sent) throw new Error("Не удалось опубликовать новость ни в одном канале. Проверь права бота.");
      return {sent, failed:failures.length};
    } finally { manualBusy=false; activeRuns--; await maybeRunPendingRestart(); }
  }
  let urgentBusy=false;
  async function checkUrgent(){
    const settings=config.schedule;
    const keywords=(settings.urgent_keywords||[]).map(x=>String(x).trim().toLowerCase()).filter(Boolean);
    if(config.telegram.posting_enabled===false||!settings.urgent_enabled||!keywords.length||urgentBusy||activeRuns||!ready||paused||applying||shutting||restarting||restartQueued()||!manualChannels().length)return;
    if(!settings.urgent_ignore_quiet&&quietNow(settings,Date.now()))return;
    urgentBusy=true;
    let entry;
    activeRuns++;
    try{
      const all=await fetcher.fetchAll(true);
      const recent=all.filter(x=>Date.parse(x.publishedAt)>Date.now()-3600000&&keywords.some(k=>(x.title+" "+(x.description||"")).toLowerCase().includes(k)));
      const fresh=db.filterUnpublished(recent,config.digest.dedup_similarity||0.86,jaccard,config.digest.memory_days||30,true);
      if(fresh.length){
        const worker=new DigestGenerator(config,generator.llm);
        const item=(await fetcher.enrichArticles(fresh.slice(0,1)))[0];
        if(item)entry=await worker.fitEntry(await worker.generateOne(item));
      }
    }catch(error){console.warn("[URGENT]",error.message);}
    finally{activeRuns--;}
    try{if(entry&&!activeRuns&&!paused&&!shutting&&!restarting&&!restartQueued())await publishPreview(entry);}
    catch(error){console.warn("[URGENT]",error.message);}
    finally{urgentBusy=false;}
  }
  const urgentTimer=setInterval(()=>void checkUrgent(),5*60000);
  urgentTimer.unref?.();
  async function runScheduled() {
    if(config.telegram.posting_enabled===false||quietNow(config.schedule,Date.now()))return;
    for (const id of targetIds()) {
      try {
        await runAndSend(id);
      } catch (error) {
        console.error("[SEND]", error.message);
      }
    }
  }
  function scheduleNext() {
    if (!ready || shutting || restarting || restartQueued()) return;
    clearSchedule();
    const min = Number(config.schedule.interval_min_minutes),
      max = Number(config.schedule.interval_max_minutes);
    if (min > 0)
      timer = setTimeout(
        async () => {
          await runScheduled();
          scheduleNext();
        },
        Math.round((min + Math.random() * (max - min)) * 60000),
      );
    else
      cronTask = cron.schedule(config.schedule.cron, runScheduled, {
        timezone: config.schedule.timezone,
      });
  }
  async function startBot() {
    await stopBot();
    const errors = validate(config, true);
    if (config.setup?.completed === false || errors.length) {
      lastError = errors.join("; ");
      return;
    }
    try {
      tracker = new ApiTracker(db, config);
      fetcher = new NewsFetcher(config, tracker, db);
      generator = new DigestGenerator(
        config,
        new LlmClient(resolveLlm(config), tracker),
      );
      telegram = new TelegramSender(config, report, new PublicationPacer(db, config.schedule, { stopped: () => paused || shutting }));
      telegram.isPublished=item=>db.hasPublished(item,config.digest.dedup_similarity||0.86,jaccard);
      telegram.service={
        status,
        check:async()=>{
          if(checkingUpdate||restarting)throw new Error("Проверка уже выполняется или сервис перезапускается.");
          checkingUpdate=true;
          try {
            const {updateSettings,readJson}=require("./services/auto_updater");
            const settings=updateSettings(config);
            const execFile=require("util").promisify(require("child_process").execFile);
            const available=await require("./services/update_revision").remoteRevision(ROOT,settings);
            if(!/^[a-f0-9]{40}$/.test(available))throw new Error("Ветка GitHub не найдена.");
            const installed=fs.existsSync(path.join(ROOT,".git"))?(await execFile("git",["rev-parse","HEAD"],{cwd:ROOT,timeout:10000})).stdout.trim():readJson(path.join(ROOT,".updates/installed.json"))?.revision;
            if(!installed)throw new Error("Установленный коммит не определён.");
            return {available,updateAvailable:available!==installed};
          } catch(error) {throw new Error(error.code?"GitHub недоступен. Попробуй позже.":error.message);}
          finally {checkingUpdate=false;}
        },
        install:()=>!restarting&&!applying&&!shutting&&!!updater?.requestNow(),
        requestRestart:async({chatId,userId})=>{
          if(!process.env.INVOCATION_ID&&process.env.pm_id===undefined)throw new Error("Перезапуск доступен только под systemd или PM2.");
          if(restarting)return {status:"restarting"};
          const existing=pendingRestart();
          if(existing)return {status:existing.phase==="update"?"update":existing.phase==="restarting"?"restarting":"queued"};
          const phase=updateInProgress()?"update":"queued";
          savePendingRestart({id:require("crypto").randomBytes(8).toString("hex"),phase,chatId:String(chatId),userId:String(userId),requestedAt:new Date().toISOString()});
          if(phase==="queued")await maybeRunPendingRestart(false);
          return {status:phase==="update"?"update":restarting?"restarting":"queued"};
        },
        onIdle:()=>maybeRunPendingRestart(true)
      };
      telegram.twoFactor = twoFactor;
      telegram.setConfigSaver(() => {
        saveConfig(configFile, config);
        clearSchedule();
        if(ready&&!shutting&&!restarting)scheduleNext();
      });
      telegram.setPreviewHandler(previewOne, publishPreview, manualChannels, entry => db.rememberPreview(entry.item,true));
      ready = false;
      lastError = "Подключение к Telegram…";
      const activeBot = telegram;
      if (args.has("--preview") || args.has("--now")) {
        ready = true;
        lastError = "";
        return;
      }
      telegram.launch((online,reason) => {
        if (telegram !== activeBot || shutting) return;
        ready = online;
        lastError = reason;
        clearSchedule();
        if (online) { console.log("[TELEGRAM] Подключение восстановлено"); scheduleNext(); void finishRestartNotice(activeBot); void maybeRunPendingRestart(); }
      }).catch((error) => {
        if (telegram === activeBot) {
          lastError = error.message;
          ready = false;
          clearSchedule();
          console.error("[TELEGRAM]", error.message);
        }
      });
    } catch (error) {
      lastError = error.message;
      ready = false;
    }
  }
  async function applyConfig(next) {
    if (
      activeRuns ||
      restarting ||
      paused ||
      applying ||
      fs.existsSync(path.join(ROOT, ".updates/control.json"))
    )
      throw new Error("Дождись завершения публикации или обновления.");
    applying = true;
    try {
      // Save before replacing live objects; a failed write leaves the current bot untouched.
      saveConfig(configFile, next);
      await stopBot();
      updater?.stop();
      for (const key of Object.keys(config)) delete config[key];
      Object.assign(config, next);
      await startBot();
      updater = new AutoUpdater(ROOT, config, {
        pause: (value) => {
          paused = value;
        },
        busy: () => activeRuns > 0 || applying,
        restart: () => process.kill(process.pid, "SIGTERM"),
      });
      updater.start();
      return status();
    } finally {
      applying = false;
      await maybeRunPendingRestart();
    }
  }
  let web;
  if (
    config.web?.enabled &&
    !/^CHANGE_ME/.test(config.web.password || "") &&
    config.web.password
  ) {
    const { createWebServer } = require("./web/server");
    web = createWebServer({
      config,
      root: ROOT,
      twoFactor,
      notifyLogin: async message => { if(!telegram)return; for(const id of config.telegram.allowed_user_ids.slice(0,20))await telegram.bot.telegram.sendMessage(id,message).catch(()=>{}); },
      botUsername: async () => { if (!telegram) throw new Error('Telegram-бот недоступен'); return (telegram.bot.botInfo || await telegram.bot.telegram.getMe()).username; },
      apply: applyConfig,
      requestUpdate: () => updater?.requestNow() || false,
      status,
      report,
      assistantLlm: () => generator?.llm,
      apiStatistics: () => buildApiReport.statistics(config, tracker || new ApiTracker(db,config)),
      runNow: async () => {
        const id = targetIds()[0];
        if (!id) throw new Error("Добавь активного получателя");
        return runAndSend(id);
      },
    });
    await new Promise((resolve, reject) => {
      web.once("error", reject);
      web.listen(
        Number(config.web.port),
        config.web.host || "127.0.0.1",
        resolve,
      );
    });
    console.log(
      `[WEB] Панель готова: ${config.web.domain ? "https://" + config.web.domain : "http://localhost:" + config.web.port}`,
    );
  }
  await startBot();
  if (!telegram && !web) {
    console.error("Бот не настроен. Запусти установщик или npm run configure.");
    clearInterval(maintenance);
    serverStats.stop();
    db.close();
    process.exitCode = 1;
    return;
  }
  updater = new AutoUpdater(ROOT, config, {
    pause: (value) => {
      paused = value;
    },
    busy: () => activeRuns > 0 || applying,
    restart: () => process.kill(process.pid, "SIGTERM"),
  });
  updater.start();
  restartWatch=setInterval(()=>{
    const request=pendingRestart();
    if(!request)return;
    if(request.phase==="update"&&!(restartNotice?.id===request.id)&&!updateInProgress()){
      request.phase="queued";savePendingRestart(request);
    }
    void maybeRunPendingRestart(true);
  },1000);
  restartWatch.unref();
  async function shutdown() {
    if (shutting) return;
    shutting = true;
    updater?.stop();
    clearInterval(restartWatch);
    await stopBot();
    web?.close();
    clearInterval(maintenance);
    serverStats.stop();
    db.close();
    process.exit(0);
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  if (args.has("--preview") || args.has("--now")) {
    try {
      console.log("Отправлено сообщений:", await runAndSend(targetIds()[0]));
    } finally {
      await shutdown();
    }
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { main };
