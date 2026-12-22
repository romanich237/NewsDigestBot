const {
  bodyFor,
  limitPost,
  telegramLimit,
  footerTail,
  completePrefix,
  visibleLength,
  sendFormatted,
  sanitizeTelegramHtml,
} = require("../services/post_format");
const { removeAttribution, cleanBody, linkedTitle, linkBody, isTelegramSource, stripTelegramSourceText } = require("../services/source_link");
const { sendWithEmoji, wrapContext } = require("./premium_icons");
const { emojiHtml } = require("../services/telegram_entities");
const { Telegraf, Markup } = require("telegraf");
const { escapeHtml, validHttpUrl } = require("../utils");
const { ImageProvider } = require("../services/image_provider");
class TelegramSender {
  constructor(config, onApi, pacer) {
    this.pacer = pacer;
    this.config = config;
    this.cfg = config.telegram;
    this.digestCfg = config.digest || {};
    this.images = new ImageProvider(config);
    this.allowed = new Set(
      (config.telegram.allowed_user_ids || []).map(String),
    );
    this.bot = new Telegraf(this.cfg.bot_token);
    this.onApi = onApi;
    this.awaiting = new Map();
    this.uiMessages = new Map();
    this.manualPreviews = new Map();
    this.pollingTask = null;
    this.pollingAbort = null;
    this.saveConfig = null;
    this.bot.use(async (ctx, next) => {
      wrapContext(ctx);
      if (!this.isAllowed(ctx)) {
        if (ctx.callbackQuery) return ctx.answerCbQuery("Нет доступа.");
        return ctx.reply("Нет доступа.");
      }
      if (ctx.chat?.type === "private") {
        const reply = ctx.reply.bind(ctx);
        ctx.reply = async (text, options) => {
          const message = await reply(text, options);
          const auth = options?.reply_markup?.inline_keyboard?.flat().some(button => /^auth_/.test(button.callback_data || ""));
          if (!auth && message?.message_id && !this.awaiting.get(ctx.chat.id)?.startsWith("editpost:") && ![...this.manualPreviews.values()].some(item => item.chat === ctx.chat.id && item.expires > Date.now() && item.messageId)) await this.rememberUi(ctx.chat.id, message.message_id);
          return message;
        };
      }
      return next();
    });
    this.register();
  }
  setConfigSaver(fn) {
    this.saveConfig = fn;
  }
  persist() {
    try {
      if (this.saveConfig) this.saveConfig(this.config);
    } catch (e) {
      console.error("[CONFIG SAVE]", e.message);
    }
  }
  isAllowed(ctx) {
    return (
      this.allowed.size === 0 || this.allowed.has(String(ctx.from?.id || ""))
    );
  }
  linkifyMentions(t) {
    return escapeHtml(t).replace(
      /@([A-Za-z0-9_]{4,32})/g,
      (m, u) => `<a href="https://t.me/${u}">${m}</a>`,
    );
  }
  footer() {
    return sanitizeTelegramHtml(this.cfg.footer_text || "", 800);
  }
  formatNews(entry) {
    return require("../services/news_format").formatNews(entry,this.config);
  }
  formatDigest(items, chatId) {
    const lines = items.map(entry => this.formatNews(entry));
    const footer = footerTail(this.config,chatId);
    const body = lines.join("\n\n");
    return body + footer;
  }
  formatSingle(item, idx, chatId) {
    const body=this.formatNews(item);
    const tail=footerTail(this.config,chatId);
    const maximum=telegramLimit(this.config);
    if(visibleLength(body+tail)>maximum) throw new Error("Новость не помещается в лимит Telegram. Текст не будет обрезан.");
    return body+tail;
  }
  async sendImage(item, chatId) {
    const image = await this.images.find(item);
    if (!image) return;
    const caption = image.telegram ? undefined : image.original
      ? `Изображение: <a href="${escapeHtml(image.authorUrl)}">${escapeHtml(image.author)}</a>`
      : `Фото: <a href="${escapeHtml(image.authorUrl)}">${escapeHtml(image.author)}</a> / <a href="${escapeHtml(image.providerUrl)}">${escapeHtml(image.provider || "открытый источник")}</a>`;
    await this.bot.telegram.sendPhoto(chatId, image.url, {
      ...(caption ? {caption, parse_mode: "HTML"} : {}),
    }).catch(error=>console.warn("[IMAGE]",error.message));
  }
  async publish(chatId, html, items, onPublished, image) {
    if (this.cfg.posting_enabled === false) throw new Error("Публикации в Telegram выключены в настройках.");
    await this.pacer?.before(chatId);
    if(this.isPublished && items.some(entry=>this.isPublished(entry.item)))return;
    if (image) await this.sendImage(image, chatId);
    if(items.length===1)html=await require("../services/interactive").appendInteractive(this.bot.telegram,chatId,html,items[0],this.config);
    const message=await sendFormatted(this.bot.telegram, chatId, html, this.config,true,undefined,items.length===1?items[0].item.replyTo:undefined);
    this.pacer?.after(chatId);
    onPublished?.(items,message);
  }
  async sendSingles(items, chatId, onPublished) {
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const html = this.formatSingle(items[i], i + 1, chatId);
      const image = this.config.images?.enabled && this.config.images?.per_post !== false ? items[i] : null;
      await this.publish(chatId, html, [items[i]], onPublished, image);
      out.push(html);
    }
    return out.join("\n");
  }
  async sendDigest(items, chatId, onPublished) {
    if (items.some(x=>x.item.replyTo) || this.config.telegram.interactive_enabled || (this.digestCfg.mode || "digest") === "single")
      return this.sendSingles(items, chatId, onPublished);
    const maximum = telegramLimit(this.config);
    const html = this.formatDigest(items,chatId);
    if (maximum && visibleLength(html) > maximum) {
      // Do not silently drop news from a digest that has been marked as sent.
      const messages = [];
      for (let i = 0; i < items.length; i++) {
        const part = this.formatSingle(items[i], i + 1);
        await this.publish(chatId, part, [items[i]], onPublished, i === 0 && this.config.images?.enabled ? items[i] : null);
        messages.push(part);
      }
      return messages.join("\n");
    }
    await this.publish(chatId, html, items, onPublished, this.config.images?.enabled ? items[0] : null);
    return html;
  }
  isOperator(ctx) {
    return ctx.chat?.type==="private" && this.allowed.has(String(ctx.from?.id));
  }
  async servicePanel(ctx) {
    if(!this.isOperator(ctx))return ctx.reply("Нет доступа.");
    const state=this.service.status();
    const text="<b>⚙️ Управление сервисом</b>\n\nВерсия: <b>"+escapeHtml(state.version)+"</b>\nСостояние: "+(state.busy?"готовится выпуск":state.ready?"работает":"не подключён");
    return ctx.reply(text,{parse_mode:"HTML",...Markup.inlineKeyboard([
      [Markup.button.callback("📊 Статистика API","api_stats")],
      [Markup.button.callback("🔄 Проверить обновления","service_check")],
      [Markup.button.callback("⬇️ Установить обновление","service_install")],
      [Markup.button.callback("🔄 Перезапустить","service_restart")],
      [Markup.button.callback("⬅️ Назад","panel")]
    ])});
  }
  menuKb() {
    return Markup.inlineKeyboard([
      [Markup.button.callback("📰 Собрать дайджест", "digest_now")],
      [Markup.button.callback("📰 Из канала","channel_digest"), Markup.button.callback("📝 Ручной пост","manual_input")],
      [Markup.button.callback("⚙️ Настройки", "settings"),Markup.button.callback("🖥 Сервис","service_panel")],
    ]);
  }
  async replyApiReport(ctx) {
    const report = String(await this.onApi());
    const options={parse_mode:"HTML",disable_web_page_preview:true};
    await ctx.reply(report,options);
  }
  settingsText() {
    const d = this.config.digest || {},
      s = this.config.schedule || {};
    const iv = s.interval_min_minutes
      ? `${s.interval_min_minutes}-${s.interval_max_minutes || s.interval_min_minutes} мин (случайно)`
      : `cron: ${s.cron || "—"}`;
    return [
      "<b>⚙️ Настройки сервиса</b>",
      "",
      `📣 Публикации в Telegram: <b>${this.cfg.posting_enabled !== false ? "включены" : "выключены"}</b>`,
      `⏱ Интервал сбора: <b>${escapeHtml(iv)}</b>`,
      `⏳ Пауза между постами: <b>${s.post_interval_min_minutes ? s.post_interval_min_minutes + "–" + s.post_interval_max_minutes + " мин" : "выключена"}</b>`,
      `🔗 Ссылка в тексте поста: <b>${d.show_source !== false ? "включена" : "выключена"}</b>`,
      `📝 Подпись: <b>${this.cfg.footer_text?.trim() ? "настроена" : "не задана"}</b>`,
    ].join("\n");
  }
  scheduleText() {
    const s=this.config.schedule;
    return ["<b>⏱ Расписание публикаций</b>","",
      "Сбор: "+(s.interval_min_minutes? s.interval_min_minutes+"–"+s.interval_max_minutes+" мин":escapeHtml(s.cron)),
      "Пауза между постами: "+(s.post_interval_min_minutes?s.post_interval_min_minutes+"–"+s.post_interval_max_minutes+" мин":"выключена"),
      "Тихие часы: "+(s.quiet_enabled?s.quiet_start+"–"+s.quiet_end:"выключены"),
      "Текущее время: "+require("../services/local_clock").localClock(s.timezone)].join("\n");
  }
  scheduleKb() {
    return Markup.inlineKeyboard([
      [Markup.button.callback("⏱ Интервал сбора","ask_interval")],
      [Markup.button.callback("⏳ Пауза между постами","ask_post_interval")],
      [Markup.button.callback("🌙 Тихие часы","ask_quiet")],
      [Markup.button.callback("🌐 Текущее время","ask_timezone")],
      [Markup.button.callback("⬅️ Назад","settings")]
    ]);
  }
  settingsKb() {
    const d = this.config.digest || {};
    return Markup.inlineKeyboard([
      [
        Markup.button.callback(
          `📣 Публикации: ${this.cfg.posting_enabled !== false ? "ВКЛ" : "ВЫКЛ"}`,
          "toggle_posting",
        ),
      ],
      [
        Markup.button.callback(
          `🔗 Ссылка в тексте: ${d.show_source !== false ? "ВКЛ" : "ВЫКЛ"}`,
          "toggle_inline",
        ),
      ],
      [Markup.button.callback("⏱ Расписание публикаций","schedule_panel")],
      [Markup.button.callback("💬 Интерактив: "+(this.cfg.interactive_enabled?"ВКЛ":"ВЫКЛ"),"toggle_interactive")],
      [Markup.button.callback("📝 Изменить подпись", "ask_footer")],
      [Markup.button.callback("✨ Получить HTML эмодзи", "emoji_html")],
      [Markup.button.callback("⬅️ Назад", "panel")],
    ]);
  }
  async sendPanel(chatId) {
    const text = "<b>📰 Новостной Джайдест</b>\n\nУправление публикациями";
    const options = {parse_mode:"HTML", ...this.menuKb()};
    return this.sendUi(chatId,text,options);
  }
  async removeUi(chatId, messageId) {
    if (!messageId) return;
    try {
      await this.bot.telegram.deleteMessage(chatId, messageId);
    } catch {
      await this.bot.telegram.editMessageReplyMarkup(chatId, messageId, undefined, {inline_keyboard: []}).catch(() => {});
    }
  }
  async rememberUi(chatId, messageId) {
    const previous = this.uiMessages.get(chatId);
    this.uiMessages.set(chatId, messageId);
    if (previous && previous !== messageId) await this.removeUi(chatId, previous);
  }
  async discardCallback(ctx) {
    await ctx.answerCbQuery().catch(() => {});
    await this.removeUi(ctx.chat.id, ctx.callbackQuery?.message?.message_id);
  }
  async sendUi(chatId,text,options) {
    const message = await sendWithEmoji((message,extra)=>this.bot.telegram.sendMessage(chatId,message,extra),text,options);
    if (message?.message_id && Number(chatId) > 0) await this.rememberUi(chatId, message.message_id);
    return message;
  }
  hasPendingPreviews() {
    for(const [id,item] of this.manualPreviews){if(item.expires<Date.now()&&!item.busy){this.manualPreviews.delete(id);void this.removeUi(item.chat,item.messageId);}}
    return [...this.manualPreviews.values()].some(item=>!item.busy&&item.expires>Date.now());
  }
  async askRestart(ctx) {
    if(!this.isOperator(ctx))return ctx.reply("Нет доступа.");
    const id=require("crypto").randomBytes(8).toString("hex");
    this.restartConfirmation={id,user:String(ctx.from.id),expires:Date.now()+60000};
    return ctx.reply("Перезапустить сервис? Текущая публикация не будет прервана. Если идёт обновление, будет использован его штатный перезапуск.",Markup.inlineKeyboard([
      [Markup.button.callback("✅ Перезапустить","service_restart_yes_"+id)],
      [Markup.button.callback("❌ Отмена","service_restart_no")]
    ]));
  }
  async channelDigestMenu(ctx,page=0) {
    if(!this.isOperator(ctx))return;
    const channels=[...new Set((this.config.news_sources.telegram?.channels||[]).map(String))];
    if(!channels.length)return ctx.reply("Нет подключённых Telegram-источников. Добавь их в веб-панели.");
    const id=require("crypto").randomBytes(6).toString("hex");
    this.channelSelection={id,channels,user:String(ctx.from.id),expires:Date.now()+600000};
    return this.channelDigestPage(ctx,page);
  }
  async channelDigestPage(ctx,page) {
    const selection=this.channelSelection;
    if(!selection||selection.user!==String(ctx.from.id)||selection.expires<Date.now())return this.channelDigestMenu(ctx);
    const {id,channels}=selection;
    page=Math.max(0,Math.min(Math.ceil(channels.length/8)-1,page));
    const {channelTitle}=require("../services/telegram_source");
    const visible=channels.slice(page*8,page*8+8);
    const names=[];
    for(let i=0;i<visible.length;i+=3) {
      names.push(...await Promise.all(visible.slice(i,i+3).map(async channel=>{
        try{return await channelTitle(channel);}catch{return channel;}
      })));
    }
    const rows=visible.map((channel,i)=>[Markup.button.callback("📰 "+Array.from(names[i]||channel).slice(0,60).join(""),"cd_pick_"+id+"_"+(page*8+i))]);
    const nav=[];
    if(page>0)nav.push(Markup.button.callback("⬅️ Пред.","cd_page_"+id+"_"+(page-1)));
    if((page+1)*8<channels.length)nav.push(Markup.button.callback("➡️ След.","cd_page_"+id+"_"+(page+1)));
    if(nav.length)rows.push(nav);
    rows.push([Markup.button.callback("⬅️ Назад","panel")]);
    return ctx.reply("📰 Выбери источник. Бот подготовит последнюю ещё не показанную новость из этого канала.",Markup.inlineKeyboard(rows));
  }
  register() {
    const manualInput=async ctx=>{
      if(!this.isOperator(ctx))return ctx.reply("Нет доступа.");
      this.awaiting.set(ctx.chat.id,"manual_news");
      await ctx.reply("📝 Отправь или перешли текст новости. ИИ сократит и перефразирует его. /cancel — отмена.");
    };
    this.bot.command("news",manualInput);
    this.bot.action("manual_input",async ctx=>{await ctx.answerCbQuery();return manualInput(ctx);});
    this.bot.command("channel",ctx=>this.channelDigestMenu(ctx));
    this.bot.action("channel_digest",async ctx=>{await ctx.answerCbQuery();return this.channelDigestMenu(ctx);});
    this.bot.action(/^cd_(pick|page)_([a-f0-9]{12})_(\d+)$/,async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      const selection=this.channelSelection;
      if(!selection||selection.id!==ctx.match[2]||selection.user!==String(ctx.from.id)||selection.expires<Date.now())return this.discardCallback(ctx);
      const index=Number(ctx.match[3]);
      await ctx.answerCbQuery();
      if(ctx.match[1]==="page")return this.channelDigestPage(ctx,index);
      const channel=selection.channels[index];
      if(!channel)return;
      this.channelSelection=null;
      await this.removeUi(ctx.chat.id,ctx.callbackQuery.message?.message_id);
      try {await ctx.reply("🔎 Получаю последние новости канала…");await this.showManualPreview(ctx,channel);}
      catch(error){await ctx.reply("⚠️ "+error.message);}
    });
    this.bot.start(async (ctx) => {
      const payload=ctx.startPayload || '';
      if (ctx.chat?.type === 'private' && ctx.message?.message_id) {
        await ctx.deleteMessage().catch(() => {});
      }
      if(payload.startsWith('auth_')) {
        if(ctx.chat.type!=='private'||!/^auth_[A-Za-z0-9_-]{32}$/.test(payload)) return ctx.reply('Недопустимый запрос.');
        const link=payload.slice(5), v=this.twoFactor?.inspect(link,ctx.from.id);
        if(!v)return ctx.reply('Запрос недействителен или истёк.');
        return ctx.reply('Запрос входа в веб-панель. Сверь код с браузером: '+v.code+'\nПодтверждай только собственный вход.',Markup.inlineKeyboard([[Markup.button.callback('✅ Подтвердить','auth_yes_'+link),Markup.button.callback('❌ Отклонить','auth_no_'+link)]]));
      }
      return ctx.reply(
        "👋 Добро пожаловать в Новостной Джайдест!\n\nУправляй новостями, источниками и публикациями.\n\nДоступные команды:\n\n/panel — управление ботом\n/emoji — HTML премиум-эмодзи\n/preview — предпросмотр дайджеста\n/digest — пересборка дайджеста\n/api — статистика API",
        Markup.inlineKeyboard([
          [Markup.button.callback("🎛 Открыть панель", "panel")],
        ]),
      );
    });
    this.bot.action(/^auth_(yes|no)_([A-Za-z0-9_-]{32})$/,async ctx=>{
      if(ctx.chat?.type!=='private'||!this.twoFactor?.decide(ctx.match[2],ctx.from.id,ctx.match[1]==='yes'))return ctx.answerCbQuery('Запрос истёк или уже обработан.');
      await ctx.answerCbQuery();
      await ctx.editMessageText(ctx.match[1]==='yes'?'Вход подтверждён. Вернись в браузер.':'Вход отклонён.');
    });
    this.bot.command("emoji", async ctx => {
      if (ctx.chat.type !== "private") return ctx.reply("Отправь команду в личном чате с ботом.");
      const message = ctx.message;
      const entities = message.entities || [];
      if (entities.some(e => e.type === "custom_emoji")) {
        const offset = message.text.indexOf(" ");
        if (offset >= 0) return this.replyEmojiHtml(ctx, message.text.slice(offset+1), entities.filter(e=>e.offset>offset).map(e=>({...e,offset:e.offset-offset-1})));
      }
      this.awaiting.set(ctx.chat.id, "emoji");
      await ctx.reply("Отправь премиум-эмодзи или текст с ними. Я верну HTML для подписи под постами.");
    });
    this.bot.command("panel", async (ctx) => this.sendPanel(ctx.chat.id));
    this.bot.command("update",ctx=>this.servicePanel(ctx));
    this.bot.command("restart",ctx=>this.askRestart(ctx));
    this.bot.action("service_panel",async ctx=>{await ctx.answerCbQuery();return this.servicePanel(ctx);});
    this.bot.action("service_check",async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery("Проверяю GitHub…");
      try {
        const result=await this.service.check();
        await ctx.reply(result.updateAvailable?"🔄 Доступно обновление: "+result.available.slice(0,8):"✅ Установлена актуальная версия.");
      } catch(error) {await ctx.reply("⚠️ Не удалось проверить обновления: "+error.message);}
    });
    this.bot.action("service_install",async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      await ctx.reply(this.service.install()?"🔄 Запрошена проверка и установка обновления. При наличии новой версии сервис перезапустится автоматически.":"⚠️ Автоматическая установка отключена или сервис занят.");
    });
    this.bot.action("service_restart",async ctx=>{await ctx.answerCbQuery();return this.askRestart(ctx);});
    this.bot.action(/^service_restart_yes_([a-f0-9]{16})$/,async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      const pending=this.restartConfirmation;
      if(!pending||pending.id!==ctx.match[1]||pending.user!==String(ctx.from.id)||pending.expires<Date.now())return this.discardCallback(ctx);
      this.restartConfirmation=null;
      await ctx.answerCbQuery();
      try {
        const result=await this.service.requestRestart({chatId:ctx.chat.id,userId:ctx.from.id});
        const messages={
          restarting:"🔄 Запрос принят. Сервис перезапускается. После запуска бот сообщит, что снова в сети.",
          queued:"🕒 Запрос сохранён. Бот дождётся завершения публикации и всех подготовленных предпросмотров, затем уведомит тебя и перезапустится автоматически.",
          update:"📦 Запрос сохранён. Сейчас выполняется обновление — оно само перезапустит бот. После запуска придёт уведомление."
        };
        await ctx.editMessageText(messages[result.status]||messages.queued).catch(()=>ctx.reply(messages[result.status]||messages.queued));
      } catch(error) {await ctx.reply("⚠️ "+error.message);}
    });
    this.bot.action("service_restart_no",async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      if(this.restartConfirmation?.user===String(ctx.from.id))this.restartConfirmation=null;
      await ctx.answerCbQuery(ctx.match[1]==="next"?"Подбираю другую новость…":"Отменено");
        if(ctx.match[1]==="next"){
          await this.removeUi(preview.chat,preview.messageId);
          if(preview.newsMessageId)await this.removeUi(preview.chat,preview.newsMessageId);
          try {await this.showManualPreview(ctx,preview.channel);} catch(error){await ctx.reply("⚠️ "+error.message);}
          await this.service?.onIdle?.();
          return;
        }
      await ctx.editMessageText("Перезапуск отменён.");
    });
    const run = async (ctx) => {
      try {
        if (ctx.chat.type !== "private") return ctx.reply("Открой личный чат с ботом.");
        await ctx.reply("🔎 Подбираю одну новость…");
        await this.showManualPreview(ctx);
      } catch (e) {
        console.error(e);
        await ctx.reply(`⚠️ Ошибка: ${e.message}`);
      }
    };
    this.bot.command("preview", run);
    this.bot.command("digest", run);
    this.bot.command("api", async (ctx) => {
      if (!this.isAllowed(ctx)) return ctx.reply("Нет доступа.");
      try {
        await this.replyApiReport(ctx);
      } catch (e) {
        await ctx.reply(`⚠️ Ошибка API-статистики: ${e.message}`);
      }
    });
    this.bot.action("panel", async (ctx) => {
      await ctx.answerCbQuery();
      const text = "<b>📰 Панель управления Новостной Джайдест</b>\n\nВыберите действие:";
      const options = {parse_mode:"HTML", ...this.menuKb()};
      await ctx.editMessageText(text,options).catch(()=>{});
    });
    this.bot.action("digest_now", async (ctx) => {
      await ctx.answerCbQuery("Подбираю одну новость…");
      try {
        if (ctx.chat.type !== "private") return ctx.reply("Открой личный чат с ботом.");
        await this.showManualPreview(ctx);
      } catch (e) {
        await ctx.reply(`Ошибка: ${e.message}`);
      }
    });
    this.bot.action(/^manual_edit_(media|button|link|preview|clear)_([a-f0-9]{16})$/,async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      const preview=this.manualPreviews.get(ctx.match[2]);
      if(!preview||!preview.manualText||preview.user!==String(ctx.from.id)||preview.chat!==ctx.chat.id||preview.busy||preview.expires<Date.now())return preview?.busy ? ctx.answerCbQuery() : this.discardCallback(ctx);
      await ctx.answerCbQuery();
      const mode=ctx.match[1];
      if(mode==="button"&&this.cfg.post_buttons_enabled===false)return ctx.reply("Кнопки отключены в веб-панели.");
      if(mode==="preview")return require("../services/manual_post").sendManual(this.bot.telegram,ctx.chat.id,this.formatSingle(preview.entry,1),preview.entry,this.config);
      if(mode==="clear"){delete preview.entry.media;delete preview.entry.autoImage;delete preview.entry.buttons;delete preview.entry.links;return ctx.reply("Вложения и ссылки удалены.");}
      this.awaiting.set(ctx.chat.id,"editpost:"+mode+":"+ctx.match[2]);
      return ctx.reply({media:"Отправь фото, видео или документ.",button:"Название | https://ссылка | цвет (бесцветный, синий, зелёный, красный)",link:"Текст ссылки | https://ссылка"}[mode]);
    });
    this.bot.action(/^manual_(yes|no|next)_([a-f0-9]{16})$/, async ctx => {
      if (ctx.chat?.type !== "private") return ctx.answerCbQuery("Нет доступа.");
      const id = ctx.match[2];
      const preview = this.manualPreviews.get(id);
      if (!preview || preview.user !== String(ctx.from.id) || preview.chat !== ctx.chat.id || preview.expires < Date.now())
        return this.discardCallback(ctx);
      if (preview.busy) return ctx.answerCbQuery("Публикация уже выполняется.");
      if (ctx.match[1] === "no" || ctx.match[1] === "next") {
        preview.busy = true;
        try { await this.onRejectPreview(preview.entry); }
        catch (error) { preview.busy = false; await ctx.answerCbQuery().catch(() => {}); return ctx.reply(error.message); }
        this.manualPreviews.delete(id);
        await ctx.answerCbQuery("Отменено");
        await ctx.editMessageText("❌ Новость отклонена. В следующих выпусках она не появится.").catch(()=>{});
        await this.service?.onIdle?.();
        return;
      }
      preview.busy = true;
      await ctx.answerCbQuery("Публикую…").catch(()=>{});
      try {
        const result = await this.onPublishPreview(preview.entry);
        this.manualPreviews.delete(id);
        await ctx.editMessageText("✅ Новость опубликована. Каналов: " + result.sent + (result.failed ? ". Не удалось отправить: " + result.failed : "")).catch(()=>{});
        await this.service?.onIdle?.();
      } catch (error) {
        preview.busy = false;
        await ctx.reply(error.message);
      }
    });
    this.bot.action("api_stats", async (ctx) => {
      await ctx.answerCbQuery();
      try {
        await this.replyApiReport(ctx);
      } catch (e) {
        await ctx.reply(`Ошибка: ${e.message}`);
      }
    });
    this.bot.action("settings", async (ctx) => {
      await ctx.answerCbQuery();
      await ctx
        .editMessageText(this.settingsText(), {
          parse_mode: "HTML",
          ...this.settingsKb(),
        })
        .catch(async () => {
          await this.sendUi(
            ctx.chat.id,
            this.settingsText(),
            { parse_mode: "HTML", ...this.settingsKb() },
          );
        });
    });
    this.bot.action("toggle_posting", async (ctx) => {
      if (!this.isOperator(ctx)) return ctx.answerCbQuery("Нет доступа.");
      this.cfg.posting_enabled = this.cfg.posting_enabled === false;
      this.persist();
      await ctx.answerCbQuery(this.cfg.posting_enabled ? "Публикации включены" : "Публикации выключены");
      await ctx.editMessageText(this.settingsText(), {
        parse_mode: "HTML",
        ...this.settingsKb(),
      }).catch(() => {});
    });
    this.bot.action("toggle_inline", async (ctx) => {
      if (!this.isAllowed(ctx)) return ctx.answerCbQuery("Нет доступа.");
      this.config.digest = this.config.digest || {};
      this.config.digest.show_source = this.config.digest.show_source === false;
      this.persist();
      await ctx.answerCbQuery(
        `Ссылка в тексте: ${this.config.digest.show_source !== false ? "ВКЛ" : "ВЫКЛ"}`,
      );
      await ctx
        .editMessageText(this.settingsText(), {
          parse_mode: "HTML",
          ...this.settingsKb(),
        })
        .catch(() => {});
    });
    this.bot.action("toggle_interactive",async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      this.cfg.interactive_enabled=!this.cfg.interactive_enabled;
      this.persist();
      await ctx.answerCbQuery("Сохранено");
      await ctx.editMessageText(this.settingsText(),{parse_mode:"HTML",...this.settingsKb()});
    });
    this.bot.action("schedule_panel",async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      await ctx.editMessageText(this.scheduleText(),{parse_mode:"HTML",...this.scheduleKb()});
    });
    for(const [action,mode,prompt] of [
      ["ask_quiet","quiet","🌙 Когда не публиковать? Введи 23:00-08:00 или off для отключения."],
      ["ask_timezone","timezone","🌐 Введи текущее местное время в формате ЧЧ:ММ, например 14:30."]
    ])this.bot.action(action,async ctx=>{
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      this.awaiting.set(ctx.chat.id,mode);
      await ctx.reply(prompt);
    });
    this.bot.command("cancel",async ctx=>{
      this.awaiting.delete(ctx.chat.id);
      await ctx.reply("Ввод отменён.");
    });
    this.bot.action("ask_interval", async (ctx) => {
      if (!this.isAllowed(ctx)) return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      this.awaiting.set(ctx.chat.id, "interval");
      await ctx.reply(
        "Введите интервал публикации в минутах:\n• одно число — фиксированный интервал, например <code>45</code>\n• диапазон — случайный интервал, например <code>30-60</code> или <code>3060</code>",
        { parse_mode: "HTML" },
      );
    });
    this.bot.action("ask_post_interval", async (ctx) => {
      if(!this.isOperator(ctx))return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      this.awaiting.set(ctx.chat.id, "post_interval");
      await ctx.reply("Пауза между постами в минутах: 5, 1-5, 60 (час), 60-120 (1–2 часа), 0 (выключить).");
    });
    this.bot.action("emoji_html", async ctx => {
      await ctx.answerCbQuery();
      if (ctx.chat.type !== "private") return ctx.reply("Открой личный чат с ботом.");
      this.awaiting.set(ctx.chat.id, "emoji");
      await ctx.reply("Отправь премиум-эмодзи или текст с ними.");
    });
    this.bot.action("ask_footer", async (ctx) => {
      if (!this.isAllowed(ctx)) return ctx.answerCbQuery("Нет доступа.");
      await ctx.answerCbQuery();
      this.awaiting.set(ctx.chat.id, "footer");
      await ctx.reply(
        "Введите текст футера (можно несколько строк, поддерживаются @username и ссылки).\nОтправьте <code>off</code>, чтобы убрать футер.",
        { parse_mode: "HTML" },
      );
    });
    this.bot.action("back", async (ctx) => {
      await ctx.answerCbQuery();
      await ctx
        .editMessageText(this.settingsText(), {
          parse_mode: "HTML",
          ...this.settingsKb(),
        })
        .catch(() => {});
    });
    this.bot.on(["text","photo","video","document"], async (ctx) => {
      const mode = this.awaiting.get(ctx.chat.id);
      const txt = String(ctx.message?.text || ctx.message?.caption || "").trim();
      if (txt.startsWith("/")) return;
      const entities = ctx.message.entities || [];
      const hasEmoji = entities.some(e => e.type === "custom_emoji");
      if (ctx.chat.type === "private" && (mode === "emoji" || (!mode && hasEmoji))) {
        if (!hasEmoji) return ctx.reply("В сообщении нет премиум-эмодзи. Отправь эмодзи из пользовательского набора Telegram.");
        this.awaiting.delete(ctx.chat.id);
        return this.replyEmojiHtml(ctx, ctx.message.text, entities);
      }
      if (!mode) return;
      if(!this.isOperator(ctx))return;
      if(typeof mode==="string"&&mode.startsWith("editpost:")) {
        const [,kind,id]=mode.split(":");
        if(kind==="button"&&this.cfg.post_buttons_enabled===false){this.awaiting.delete(ctx.chat.id);return ctx.reply("Кнопки отключены в веб-панели.");}
        const preview=this.manualPreviews.get(id);
        if(!preview||preview.user!==String(ctx.from.id)||preview.busy||preview.expires<Date.now()){this.awaiting.delete(ctx.chat.id);return ctx.reply("Предпросмотр истёк.");}
        const helper=require("../services/manual_post");
        try {
          if(kind==="media"){const media=helper.attachment(ctx.message);if(!media)throw Error("Отправь фото, видео или документ.");preview.entry.media=media;}
          else {const key=kind==="button"?"buttons":"links";const list=preview.entry[key]||[];if(list.length>=5)throw Error("Не более пяти элементов.");preview.entry[key]=[...list,helper.parseLink(txt,kind==="button")];}
          this.awaiting.delete(ctx.chat.id);return ctx.reply("✅ Добавлено. Нажми «Предпросмотр» в меню новости.");
        }catch(error){return ctx.reply(error.message);}
      }
      if(mode==="manual_news") {
        if((txt.length<20&&!/^https:\/\/\S+$/i.test(txt.trim()))||txt.length>16000)return ctx.reply("Отправь текст новости от 20 до 16000 символов.");
        try {await ctx.reply("📝 Обрабатываю новость…");await this.showManualPreview(ctx,undefined,txt,require("../services/manual_post").attachment(ctx.message));this.awaiting.delete(ctx.chat.id);}
        catch(error){await ctx.reply("⚠️ "+error.message);}
        return;
      }
      if(mode==="quiet"||mode==="timezone") {
        const schedule=this.config.schedule;
        if(mode==="quiet") {
          if(/^off$/i.test(txt))schedule.quiet_enabled=false;
          else {
            const match=txt.match(/^([01]\d|2[0-3]):([0-5]\d)\s*[-–—]\s*([01]\d|2[0-3]):([0-5]\d)$/);
            if(!match)return ctx.reply("Формат: 23:00-08:00 или off.");
            const start=match[1]+":"+match[2],end=match[3]+":"+match[4];
            if(start===end)return ctx.reply("Начало и конец должны отличаться.");
            Object.assign(schedule,{quiet_enabled:true,quiet_start:start,quiet_end:end});
          }
        } else {
          try {schedule.timezone=require("../services/local_clock").zoneFromClock(txt,new Date(),[schedule.timezone]);}catch(error){return ctx.reply(error.message);}
        }
        this.persist();
        this.awaiting.delete(ctx.chat.id);
        return ctx.reply("✅ Сохранено.\n\n"+this.scheduleText(),{parse_mode:"HTML",...this.scheduleKb()});
      }
      if (mode === "post_interval") {
        const match = txt.match(/^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?$/);
        if (!match) return ctx.reply("Введите число или диапазон, например 5 или 1-5.");
        const min = Number(match[1]);
        const max = Number(match[2] ?? match[1]);
        if (min > max || max > 1440 || (min === 0 && max !== 0)) return ctx.reply("Допустимо 0 или 1–1440 минут. Минимум не больше максимума.");
        this.config.schedule.post_interval_min_minutes = min;
        this.config.schedule.post_interval_max_minutes = max;
        this.persist();
        this.awaiting.delete(ctx.chat.id);
        await ctx.reply(min ? `Пауза между постами: ${min}–${max} мин.` : "Пауза отключена.", this.scheduleKb());
      } else if (mode === "interval") {
        const m =
          txt.match(/^(\d{1,4})(?:\s*[-–—]\s*|\s+)(\d{1,4})$/) ||
          txt.match(/^(\d{1,4})$/);
        if (!m)
          return ctx.reply(
            "Не понял формат. Примеры: <code>45</code> или <code>30-60</code>. Попробуйте ещё раз.",
            { parse_mode: "HTML" },
          );
        const a = Number(m[1]),
          b = m[2] ? Number(m[2]) : a;
        const mn = Math.min(a, b),
          mx = Math.max(a, b);
        if (mn < 1 || mx > 1440)
          return ctx.reply(
            "Интервал должен быть от1 до1440 минут. Попробуйте ещё раз.",
          );
        this.config.schedule = this.config.schedule || {};
        this.config.schedule.interval_min_minutes = mn;
        this.config.schedule.interval_max_minutes = mx;
        this.persist();
        this.awaiting.delete(ctx.chat.id);
        await ctx.reply(
          `✅ Интервал публикации: каждые <b>${mn}${mx !== mn ? "-" + mx : ""} мин</b>${mx !== mn ? " (случайно)" : ""}.\nИзменение применено без перезапуска.`,
          { parse_mode: "HTML", ...this.settingsKb() },
        );
      } else if (mode === "footer") {
        if (/^off$/i.test(txt)) {
          delete this.cfg.footer_text;
          this.persist();
          this.awaiting.delete(ctx.chat.id);
          await ctx.reply("✅ Футер удалён.", { ...this.settingsKb() });
        } else {
          if (txt.length > 300)
            return ctx.reply(
              "Слишком длинный текст (макс.300 символов). Попробуйте ещё раз.",
            );
          const html = hasEmoji ? emojiHtml(ctx.message.text, entities) : this.linkifyMentions(txt);
          if (html.length > 800) return ctx.reply("HTML подписи длиннее 800 символов. Сократи текст.");
          this.cfg.footer_text = sanitizeTelegramHtml(html, 800);
          this.persist();
          this.awaiting.delete(ctx.chat.id);
          await ctx.reply(`✅ Футер обновлён:\n${this.cfg.footer_text}`, {
            parse_mode: "HTML",
            ...this.settingsKb(),
          });
        }
      }
    });
  }
  async replyEmojiHtml(ctx, text, entities) {
    const html = emojiHtml(text, entities);
    if (html.length > 3500) return ctx.reply("Слишком длинное сообщение. Отправь эмодзи небольшими группами.");
    await ctx.reply("Скопируй HTML и вставь в поле «Подпись под постами» в веб-панели:\n\n<pre>" + escapeHtml(html) + "</pre>", {parse_mode:"HTML"});
  }
  launch(onState = () => {}) {
    if (this.pollingTask) return this.pollingTask;
    const controller = new AbortController();
    this.pollingAbort = controller;
    const signal = controller.signal;
    const pause = ms => new Promise(resolve => {
      if (signal.aborted) return resolve();
      const done = () => { clearTimeout(timer); signal.removeEventListener("abort",done); resolve(); };
      const timer = setTimeout(done,ms);
      signal.addEventListener("abort",done,{once:true});
    });
    this.pollingTask = (async () => {
      let offset = 0, failures = 0, initialized = false;
      while (!signal.aborted) {
        try {
          if (!initialized) {
            this.bot.botInfo = await this.bot.telegram.callApi("getMe", {}, {signal});
            if (signal.aborted) break;
            await this.bot.telegram.callApi("deleteWebhook",{drop_pending_updates:false},{signal});
            try {
              await this.bot.telegram.callApi("setMyCommands",{commands:[
                {command:"start",description:"Главное меню"},
                {command:"panel",description:"Панель управления"},
                {command:"preview",description:"Предпросмотр новости"},
                {command:"channel",description:"Дайджест из Telegram-канала"},
                {command:"digest",description:"Подготовить новость"},
                {command:"api",description:"Статистика API"},
                {command:"emoji",description:"Получить HTML эмодзи"},
                {command:"update",description:"Управление обновлениями"},
                {command:"restart",description:"Перезапустить сервис"},
                {command:"cancel",description:"Отменить ввод"}
              ]},{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
            } catch(error) {console.warn("[TELEGRAM COMMANDS]",error.response?.error_code||error.name);}
            initialized = true;
          }
          const updates = await this.bot.telegram.callApi("getUpdates", {
            offset, timeout:20, limit:20, allowed_updates:["message","callback_query"]
          }, {signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
          if (signal.aborted) break;
          if (failures || !this.pollingOnline) {
            this.pollingOnline = true;
            onState(true,"");
          }
          failures = 0;
          for (const update of updates) {
            if (signal.aborted) break;
            try { await this.bot.handleUpdate(update); }
            catch (error) { console.error("[TELEGRAM UPDATE]",error.message); }
            offset = update.update_id + 1;
          }
        } catch (error) {
          if (signal.aborted) break;
          const code = error.response?.error_code;
          this.pollingOnline = false;
          if (code === 401 || code === 403) {
            onState(false,"Telegram отклонил токен или доступ. Проверь настройки.");
            break;
          }
          failures++;
          const conflict = code === 409;
          const wait = code === 429
            ? Math.max(5,Number(error.response?.parameters?.retry_after)||5)*1000
            : conflict ? Math.min(120000,15000*2**Math.min(failures-1,3)) : Math.min(60000,5000*2**Math.min(failures-1,4));
          const reason = conflict ? "Конфликт Telegram: возможен предыдущий или другой экземпляр бота. Повтор подключения через "+Math.round(wait/1000)+" сек." : "Связь с Telegram прервана. Повтор подключения через "+Math.round(wait/1000)+" сек.";
          onState(false,reason);
          console.warn("[TELEGRAM]",code||error.name,reason);
          await pause(wait);
        }
      }
    })().finally(() => {
      this.pollingOnline = false;
      this.pollingTask = null;
      this.pollingAbort = null;
    });
    return this.pollingTask;
  }
  async stop() {
    const task = this.pollingTask;
    this.pollingAbort?.abort();
    if (task) await task;
  }
  async showManualPreview(ctx, channel, manualText, media) {
    for (const [id, item] of this.manualPreviews) {
      if (!item.busy && (item.expires < Date.now() || item.user === String(ctx.from.id))) {
        this.manualPreviews.delete(id);
        await this.removeUi(item.chat, item.messageId);
      }
    }
    if (this.manualPreviews.size >= 100) throw new Error("Слишком много ожидающих публикаций.");
    const entry = await this.onPreview(channel,manualText);
    if(media)entry.media=media;
    const html = this.formatSingle(entry, 1);
    const newsMessage = await require("../services/manual_post").sendManual(this.bot.telegram,ctx.chat.id,html,entry,this.config);
    const channels = this.getManualChannels();
    if (!channels.length) return;
    const id = require("crypto").randomBytes(8).toString("hex");
    this.manualPreviews.set(id, {entry, channel, manualText, newsMessageId:newsMessage?.message_id, user:String(ctx.from.id), chat:ctx.chat.id, expires:Date.now()+30*60000, busy:false});
    const warning=entry.editorialWarning?"⚠️ Редакционная проверка: "+String(entry.editorialWarning).slice(0,300)+"\n\n":"";
    const confirmation = await ctx.reply(warning+"📰 Опубликовать эту новость в подключённых Telegram-каналах ("+channels.length+")?", Markup.inlineKeyboard([
      ...(manualText ? [
        [Markup.button.callback("📎 Вложение","manual_edit_media_"+id),...(this.cfg.post_buttons_enabled!==false?[Markup.button.callback("🔗 Кнопка","manual_edit_button_"+id)]:[])],
        [Markup.button.callback("🔗 Ссылка в тексте","manual_edit_link_"+id)],
        [Markup.button.callback("🔎 Предпросмотр","manual_edit_preview_"+id),Markup.button.callback("🗑 Очистить","manual_edit_clear_"+id)]
      ] : []),
      [Markup.button.callback("❌ Отклонить","manual_no_"+id),...(!manualText?[Markup.button.callback("🔄 Другая новость","manual_next_"+id)]:[])],
      [Markup.button.callback("✅ Опубликовать","manual_yes_"+id)]
    ]));
    const preview = this.manualPreviews.get(id);
    preview.messageId = confirmation?.message_id;
    const timer = setTimeout(() => {
      const current = this.manualPreviews.get(id);
      if (!current || current.busy) return;
      this.manualPreviews.delete(id);
      void this.removeUi(preview.chat, preview.messageId);
    }, 30 * 60000);
    timer.unref?.();
  }
  setPreviewHandler(fn, publish, channels, reject) {
    this.onPreview = fn;
    this.onPublishPreview = publish;
    this.getManualChannels = channels;
    this.onRejectPreview = reject;
  }
}
module.exports = TelegramSender;
