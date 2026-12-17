const setupSteps = ["telegram", "ai", "news"];
const setupHints = [
  "Создай бота через @BotFather, укажи свой Telegram ID и добавь канал или личный чат для публикаций. Бот должен иметь право отправлять сообщения.",
  "Укажи адрес API, ключ и точное имя модели. Остальные параметры можно оставить стандартными.",
  "Готовые RSS-ленты уже добавлены. Можно сразу запустить бота или подключить другие источники."
];
const basicFields = {
  telegram:["bot_token","allowed_user_ids","targets","footer_text","max_post_chars","post_buttons_enabled"],
  custom:["base_url","api_key","model","enabled"],
  openai:["api_key","model"],gemini:["api_key","model"],ai:["provider","web_search","format"],
  digest:["mode","items_count","countries","russia_focused","international","exclude_only","keywords","exclude_keywords"],
  schedule:["interval_min_minutes","interval_max_minutes","post_interval_min_minutes","post_interval_max_minutes","timezone"],
  news_sources:["rss_feeds","telegram","hacker_news","currents"],
  web:["password","login_notifications","telegram_2fa"],
  images:["enabled","provider","access_key"]
};
const openGroups = new Set();
function fold(parent,title,key,initial=false) {
  const details=node("details",{class:"simple-fold"});
  details.open=openGroups.has(key) || initial;
  details.append(node("summary",{},title));
  const content=node("div",{class:"fold-content"});
  details.append(content);
  details.ontoggle=()=>{if(details.open)openGroups.add(key);else openGroups.delete(key);};
  parent.append(details);
  return content;
}
function setupIssue() {
  const t=config.telegram || {}, a=config[config.ai?.provider || "custom"] || {};
  const present=(key,value)=>secrets.has(key)||!!String(value||"").trim()&&!/^YOUR_/i.test(value);
  if (current==="telegram") {
    if(!present("telegram.bot_token",t.bot_token)) return "Введи токен бота из @BotFather.";
    if(!t.allowed_user_ids?.length || t.allowed_user_ids.some(id=>!/^\d+$/.test(String(id))||Number(id)<=0)) return "Укажи числовой ID администратора.";
    const targets=t.targets||[];
    if(!targets.some(x=>x.enabled!==false&&String(x.chat_id||"").trim())) return "Добавь хотя бы одного получателя публикаций.";
    if(targets.some(x=>!String(x.chat_id||"").trim())) return "Заполни адрес каждого получателя или удали пустую карточку.";
  }
  if(current==="ai") {
    if(!present((config.ai?.provider || "custom")+".api_key",a.api_key)) return "Введи ключ API модели.";
    if(!a.model||/^YOUR_/i.test(a.model)) return "Укажи название модели.";
    try { if(config.ai?.provider==="custom" && !["http:","https:"].includes(new URL(a.base_url).protocol)) throw Error(); } catch {return "Укажи корректный адрес API, начиная с https://.";}
    if(a.enabled===false) return "Включи основную модель.";
  }
  return "";
}
function setSetupMode(required) {
  setupRequired = required;
  document.body.classList.toggle("initial-setup", required);
  $("setupNotice").hidden = !required;
  $("navMore").hidden = required;
  $("navigation").classList.toggle("setup-nav",required);
  $("setupControls").hidden = !required;
  for (const button of $("navigation").children) button.hidden = required && !setupSteps.includes(button.dataset.section);
  for (const option of $("mobileNavigation").options) option.disabled = required && !setupSteps.includes(option.value);
  $("activate").hidden = required;
  $("saveDraft").hidden = required;
}
function show(name) {
  if (setupRequired && !setupSteps.includes(name)) name = "telegram";
  current = name;
  const path = '/'+name;
  if(location.pathname!==path) history.pushState(null,'',path);
  document.body.classList.toggle("assistant-page",name==="assistant");
  if (["images","updates","monitoring","web","publication"].includes(name)) { $("navigation").classList.add("expanded"); $("navMore").textContent="Меньше настроек"; $("navMore").setAttribute("aria-expanded","true"); }
  const step = setupSteps.indexOf(name);
  if (setupRequired) {
    $("setupProgress").textContent = "Шаг " + (step + 1) + " из " + setupSteps.length;
    $("setupHint").textContent = setupHints[step];
    $("setupMeter").value = step+1;
    $("setupStepNames").querySelectorAll("span").forEach((item,i)=>item.classList.toggle("selected",i===step));
    $("setupBack").hidden = step === 0;
    $("setupNext").textContent = step === setupSteps.length - 1 ? "Проверить и запустить" : "Продолжить";
  }
  $("mobileNavigation").value = name;
  $("pageName").textContent = SECTIONS.find((s) => s[0] === name)[1];
  for (const b of $("navigation").children) {
    b.classList.toggle("active", b.dataset.section === name);
    if (b.dataset.section === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  document.body.classList.toggle("overview-page",name==="overview");
  $("overview").hidden = name !== "overview";
  $("editor").hidden = name === "overview";
  if (name === "overview") return;
  const section = SECTIONS.find((s) => s[0] === name);
  $("sectionTitle").textContent = section[1];
  $("sectionDescription").textContent = setupRequired ? "" : section[2];
  $("fields").replaceChildren();
  if(name==="assistant"){renderAssistant();return;}
  const keys =
    name === "ai"
      ? [
          "ai",
          config.ai?.provider || "custom",
          "backup_ai",
        ]
      : section[3];
  for (const key of keys) {
    if (config[key] === undefined) continue;

    if (key==="backup_ai") {
      renderField(key,config[key],[key],fold($("fields"),"Резервная модель (необязательно)","backup-ai"));
    } else renderField(key, config[key], [key], $("fields"));
  }
  if (name === "telegram" && !setupRequired && config.digest?.show_source !== undefined) {
    const sourceGroup = node("div", { class: "group source-setting" });
    sourceGroup.append(
      node("h2", {}, "Ссылка на оригинал"),
      node(
        "p",
        { class: "help" },
        "Ссылка на оригинал внутри текста публикации. При отправке в Telegram ссылки на исходные Telegram-каналы не добавляются.",
      ),
    );
    renderField(
      "show_source",
      config.digest.show_source,
      ["digest", "show_source"],
      sourceGroup,
    );
    $("fields").append(sourceGroup);
  }
  if(name==="web"&&!setupRequired)renderSettingsTransfer($("fields"));
  if (name === "ai") {
    const test = node(
      "button",
      { type: "button", class: "secondary test-connection" },
      "Проверить модель",
    );
    test.onclick = () => testLlm(test, config.ai?.provider || "custom");
    $("fields").append(test);
    if (config.backup_ai?.enabled) {
      const backupTest = node("button", {type: "button", class: "secondary test-connection"}, "Проверить резервную модель");
      backupTest.onclick = () => testLlm(backupTest, "backup_ai");
      $("fields").append(backupTest);
    }
  }
}
