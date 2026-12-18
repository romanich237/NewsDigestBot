function localClock(zone,now=new Date()) {
  return new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
}
function zoneFromClock(clock,now=new Date(),preferred=[]) {
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))throw new Error("Введи время в формате ЧЧ:ММ.");
  const [h,m]=clock.split(":").map(Number);
  const raw=h*60+m-now.getUTCHours()*60-now.getUTCMinutes();
  const offsets=[raw,raw-1440,raw+1440].filter(x=>x>=-720&&x<=840);
  const zones=[...preferred,...Array.from({length:27},(_,i)=>i-12).map(x=>x===0?"UTC":"Etc/GMT"+(x>0?"-":"+")+Math.abs(x)), "Asia/Kolkata","Asia/Kathmandu","Asia/Kabul","Asia/Tehran","Asia/Yangon","Australia/Darwin","Australia/Eucla","Pacific/Chatham","Australia/Adelaide","America/St_Johns","Pacific/Marquesas"];
  const match=zones.find(zone=>{
    try {
      const [zh,zm]=localClock(zone,now).split(":").map(Number);
      const distance=Math.abs(zh*60+zm-h*60-m);
      return Math.min(distance,1440-distance)<=3;
    }catch{return false;}
  });
  if(!match||!offsets.length)throw new Error("Не удалось определить смещение. Проверь текущее время и попробуй ещё раз.");
  return match;
}

function renderField(key, value, parts, parent) {
  const full = parts.join(".");
  if(full==="digest.emoji_catalog"){
    const box=node("div",{class:"group"});
    box.append(node("h2",{},"Наборы премиум-эмодзи"));
    const pack=node("input",{placeholder:"https://t.me/addemoji/Название"});
    const load=node("button",{type:"button",class:"secondary"},"Загрузить набор");
    const status=node("p",{class:"help"});
    const area=node("textarea",{rows:5,placeholder:"ID|эмодзи"});
    area.value=(value||[]).join("\n");
    area.oninput=()=>setValue(parts,area.value.split("\n").filter(Boolean).slice(0,200));
    load.onclick=async()=>{load.disabled=true;try{const result=await api("/api/test/emoji-pack",{config,pack:pack.value});const rows=[...new Map([...area.value.split("\n").filter(Boolean),...result.rows].map(x=>[x.split("|")[0],x])).values()].slice(0,200);area.value=rows.join("\n");setValue(parts,rows);status.textContent=result.title+": сохранено "+rows.length+" эмодзи. Сохрани настройки.";}catch(e){status.textContent=e.message;}finally{load.disabled=false;}};
    box.append(pack,load,status,area);parent.append(box);return;
  }
  if(full==="digest.countries") {
    const area=node("textarea",{rows:3,placeholder:"Россия\nБеларусь\nКазахстан","aria-label":"Страны новостей"});
    area.value=(value||[]).join("\n");
    area.oninput=()=>setValue(parts,[...new Set(area.value.split(/[\\n,;]+/).map(x=>x.trim()).filter(Boolean))].slice(0,195));
    parent.append(node("label",{},"Страны новостей"),area,node("small",{},"Одна страна на строку. Пустой список — весь мир."));return;
  }
  if(full==="digest.keywords" && config.digest.exclude_only) return;
  if (HIDDEN.has(full) || full === "digest.max_post_chars" || key==="extra_keys") return;
  if(key==="api_key" && /^(custom|openai|gemini|backup_ai|news_sources)\./.test(full)) {
    let owner=config;for(const part of parts.slice(0,-1))owner=owner[part];
    const wrap=node("div",{class:"group"});wrap.append(node("h2",{},"Дополнительные API-ключи"),node("p",{class:"help"},"Резервные ключи используются при ошибке авторизации или квоты основного ключа."));
    const list=owner.extra_keys||[];
    list.forEach((item,i)=>{const row=node("div",{class:"array-item"}),input=node("input",{type:"password",autocomplete:"new-password",placeholder:"Ключ "+(i+2)}),remove=node("button",{type:"button",class:"secondary"},"Удалить");input.value=item.api_key||"";input.oninput=()=>{item.api_key=input.value.trim();markDirty();};remove.onclick=()=>{list.splice(i,1);markDirty();show(current);};row.append(input,remove);wrap.append(row);});
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить API-ключ");add.disabled=list.length>=10;add.onclick=()=>{owner.extra_keys=list;list.push({key_id:crypto.randomUUID(),api_key:""});markDirty();show(current);};wrap.append(add);parent.append(wrap);
  }
  let meta = META[key] || [
    "Дополнительный параметр",
    "Дополнительная настройка. Значение сохраняется в конфигурации сервера.",
  ];
  if (full === "ai.web_search") { if (!["openai","gemini"].includes(config.ai?.provider)) return; meta=["Поиск новостей в интернете","Дополнительный поиск при нехватке новостей. Может тарифицироваться отдельно; при включённом бюджете ИИ поиск отключается."]; }
  if (full === "openai") meta=["ChatGPT (OpenAI)","Ключ с platform.openai.com и модель API."];
  if (full === "gemini") meta=["Google Gemini","Ключ из Google AI Studio и модель API."];
  if (full === "telegram.max_post_chars") meta = ["Лимит публикации в Telegram","100–4096 видимых символов, включая подпись. Ограничение не влияет на другие соцсети."];
  if (full === "images.provider") meta = ["Источник открытых фото","Unsplash использует ключ, а Wikimedia Commons работает без ключа."];
  if (full === "images.access_key") meta = ["Unsplash Access Key","Необязателен при выборе Wikimedia или включённом резервном поиске открытых изображений."];
  if (full === "publication.vk.max_chars") meta = ["Лимит публикации ВКонтакте","100–4096 символов вместе со ссылкой на оригинал."];
  if (full === "publication.mastodon.max_chars") meta = ["Лимит публикации Mastodon","100–10000 символов вместе со ссылкой и хэштегами. Укажи не больше лимита своего сервера (обычно 500)."];
  if (parts[0] === "news_sources" && key === "language") meta = ["Язык новостей","Выбери язык материалов. Код сохраняется автоматически."];
  if (parts[0] === "news_sources" && key === "country") meta = ["Страна","Выбери страну, по которой искать новости. Доступность зависит от источника."];
  if (parts[0] === "news_sources" && key === "page_size") meta = ["Новостей за запрос","Выбери готовое количество или введи своё. Ограничения зависят от тарифа источника."];
  if(full==="news_sources.hacker_news") meta=["Hacker News","IT, программирование, ИИ и стартапы. API-ключ не нужен."];
  if(full==="news_sources.currents") meta=["Currents API","Новости через API-ключ. Не более 250 запросов в сутки."];
  if(full==="monitoring.free_limits.currents") meta=["Currents API","Локальная суточная квота."];
  if(full==="news_sources.hacker_news.feed") meta=["Лента","Выбери тип новостей."];
  if(full==="news_sources.hacker_news.min_score") meta=["Минимальный рейтинг","Отсеивание материалов по числу голосов."];
  if(full==="news_sources.hacker_news.limit") meta=["Размер выборки","Число проверяемых материалов, от 1 до 50."];
  if (full === "news_sources.telegram") meta = ["Telegram-каналы", "Добавляй каждый канал отдельной строкой и проверяй, открыт ли он для публичного просмотра. Приватные каналы нельзя прочитать через публичную ленту t.me/s."];
  if (key === "type" && parts[0] === "news_sources")
    meta = [
      "Формат источника",
      "RSS — обычная новостная лента. JSON API — ответ сервера, для которого ниже задаются пути к списку новостей и его полям.",
    ];
  if(full==="news_sources.telegram.channels"&&Array.isArray(value)) {
    const wrap=node("div",{class:"group"});
    wrap.append(node("h2",{},"Telegram-каналы"),node("p",{class:"help"},"Каждый канал — отдельная строка. Поддерживаются @username и ссылки https://t.me/username. Нажми «Проверить», чтобы определить публичный или приватный канал."));
    if(!value.length)wrap.append(node("p",{class:"empty"},"Каналы ещё не добавлены."));
    value.forEach((channel,index)=>{
      const box=node("div",{class:"array-item"});
      const heading=node("div",{class:"item-heading"});
      const fallbackTitle=v=>String(v||"").trim().replace(/^https:\/\/t\.me\/(?:s\/)?/i,"").replace(/^@/,"")||"Новый канал";
      const channelHeading=node("h2",{},fallbackTitle(channel));
      heading.append(channelHeading);
      const loadTitle=async(candidate)=>{
        if(!candidate)return;
        try{const result=await api("/api/telegram-channel-title",{channel:candidate});if(input.value.trim()===candidate&&result.title)channelHeading.textContent=result.title;}catch{}
      };
      const remove=node("button",{type:"button",class:"secondary remove"},"Удалить");
      remove.onclick=()=>{value.splice(index,1);markDirty();show(current);};
      heading.append(remove);box.append(heading);
      const input=node("input",{type:"text",autocomplete:"off",placeholder:"@username или https://t.me/username"});
      input.value=channel||"";
      input.oninput=()=>{value[index]=input.value.trim();channelHeading.textContent=fallbackTitle(input.value);markDirty();};
      input.onchange=()=>loadTitle(input.value.trim());
      void loadTitle(input.value.trim());
      const controls=node("div",{class:"actions"});
      const check=node("button",{type:"button",class:"secondary"},"Проверить канал");
      const status=node("p",{class:"help"},"Статус не проверен.");
      check.onclick=async()=>{
        const candidate=input.value.trim();
        if(!candidate){status.textContent="Сначала укажи канал.";return;}
        check.disabled=true;check.textContent="Проверяем…";status.textContent="Проверяем публичность и доступность Telegram…";
        try{
          const result=await api("/api/test/telegram-channel",{config,channel:candidate});
          if(input.value.trim()!==candidate)return;
          if(result.title)channelHeading.textContent=result.title;
          status.textContent=(result.isPrivate?"🔒 Приватный канал. ":"🌐 Публичный канал. ")+result.message+(Number.isInteger(result.textPosts)?" Текстовых постов: "+result.textPosts+".":"")+(result.botMember===true?" Бот добавлен в канал.":result.botMember===false?" Бот не добавлен в канал (для публичного парсинга это не требуется).":"");
          status.classList.toggle("invalid",!!result.isPrivate||!result.ok);
          status.classList.toggle("valid",!!result.ok&&!result.isPrivate);
        }catch(error){status.textContent="⚠️ "+error.message;status.classList.add("invalid");}
        finally{check.disabled=false;check.textContent="Проверить канал";}
      };
      controls.append(check);box.append(input,controls,status);wrap.append(box);
    });
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить канал");
    add.onclick=()=>{value.push("");markDirty();show(current);};
    wrap.append(add);parent.append(wrap);return;
  }
  if (
    Array.isArray(value) &&
    ((value[0] && typeof value[0] === "object") ||
      ["telegram.targets", "news_sources.custom"].includes(full))
  ) {
    const wrap = node("div", {
      class: `group ${full === "updates" ? "compact-group" : ""}`,
    });
    wrap.append(node("h2", {}, meta[0]), node("p", { class: "help" }, meta[1]));
    if (!value.length)
      wrap.append(node("p", { class: "empty" }, "Пока ничего не добавлено."));
    value.forEach((item, i) => {
      const box = node("div", { class: "array-item" });
      const heading = node("div", { class: "item-heading" });
      heading.append(
        node("h2", {}, item.name || `Получатель / источник ${i + 1}`),
      );
      const remove = node(
        "button",
        { type: "button", class: "secondary remove" },
        "Удалить из списка",
      );
      remove.onclick = () => {
        value.splice(i, 1);
        markDirty();
        show(current);
      };
      heading.append(remove);
      box.append(heading);
      Object.entries(item).filter(([k])=>full!=="telegram.targets"||!["footer_mode","footer_text"].includes(k)).forEach(([k,v])=>renderField(k,v,[...parts,i,k],box));
      if(full==="telegram.targets"){
        const footerBox=node("div",{class:"group target-footer"});
        footerBox.append(node("h2",{},"Подпись под постами"));
        const mode=node("select",{class:"footer-mode","aria-label":"Режим подписи"});
        for(const [id,label] of [["inherit","Общая подпись"],["custom","Своя подпись"],["none","Без подписи"]])mode.append(node("option",{value:id},label));
        mode.value=item.footer_mode||"inherit";
        const editor=node("div");
        const draw=()=>{editor.replaceChildren();if(mode.value==="custom")editor.append(window.PanelEditor.createHtmlEditor(item.footer_text||"",v=>{item.footer_text=v;markDirty();}));};
        mode.onchange=()=>{item.footer_mode=mode.value;markDirty();draw();};
        footerBox.append(mode,editor);draw();box.append(footerBox);
      }
      wrap.append(box);
    });
    const add = node(
      "button",
      { type: "button", class: "secondary" },
      full === "telegram.targets" ? "Добавить получателя" : "Добавить источник",
    );
    add.onclick = () => {
      value.push(
        full === "telegram.targets"
          ? { name: "Мой канал", type: "channel", chat_id: "", enabled: true }
          : {
              name: "Мой источник",
              enabled: false,
              type: "rss",
              url: "https://example.com/rss",
              method: "GET",
              headers: {},
              params: {},
              items_path: "items",
              fields: {
                title: "title",
                description: "description",
                url: "url",
                published_at: "publishedAt",
                source: "source",
              },
            },
      );
      markDirty();
      show(current);
    };
    wrap.append(add);
    parent.append(wrap);
    return;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const wrap = node("div", {
      class: `group ${full === "updates" ? "compact-group" : ""}`,
    });
    wrap.append(node("h2", {}, meta[0]), node("p", { class: "help" }, meta[1]));
    if (["headers", "params"].includes(key)) {
      jsonInput(value, parts, wrap);
    } else {
      const entries=Object.entries(value).filter(([k])=>!(full==="digest"&&k==="show_source"));
      const disabledGroup = value.enabled === false && (full.startsWith("news_sources.") || full.startsWith("publication.") || full==="backup_ai" || full==="images");
      const visible=disabledGroup?entries.filter(([k])=>k==="enabled"):entries;
      const basic=basicFields[full];
      if (basic) {
        const first=visible.filter(([k])=>basic.includes(k));
        const rest=visible.filter(([k])=>!basic.includes(k));
        const draw=([k,v],target)=>renderField(k,v,[...parts,k],target);
        first.forEach(item=>draw(item,wrap));
        if (rest.length) {
          const extra=fold(wrap,full==="news_sources"?"Другие источники и расширенные настройки":"Дополнительные настройки",full+"-extra");
          rest.forEach(item=>draw(item,extra));
        }
      } else visible.forEach(([k,v])=>renderField(k,v,[...parts,k],wrap));
    }
    parent.append(wrap);
    return;
  }
  const field = node("div", { class: "field" }),
    id = "field-" + ++sequence,
    copy = node("div", { class: "field-copy" }),
    control = node("div", { class: "field-control" });
  copy.append(node("label", { for: id }, meta[0]));
  let input;
  let choices = ENUMS[full];
  if(key==="audience_region") choices=[["global","Без региональных ограничений"],["ru","Россия"],["eu","Европейский союз"],["us","США"],["custom","Свои ограничения"]];
  if(full==="news_sources.source_mode") choices=[["all","Все включённые источники"],["telegram_only","Только Telegram-каналы"]];
  if(full==="images.provider") choices=[["unsplash","Unsplash с резервом Wikimedia"],["wikimedia","Только Wikimedia Commons"]];
  if(key==="audience_age") choices=[["adult","Взрослая"],["family","Семейная"]];
  if(full==="news_sources.hacker_news.feed") choices=[["topstories","Популярные"],["newstories","Новые"],["beststories","Лучшие"]];
  const localeField = parts[0] === "news_sources" && ["language","country"].includes(key) && ["newsapi","gnews","mediastack","google_news","currents"].includes(parts[1]);
  if (localeField) {
    choices = window.PanelFields.localeChoices(parts[1],key);
    if (key === "country" && parts[1] === "gnews") choices.unshift(["","Все страны"]);
    if (!choices.some(([code])=>code===value)) choices.unshift([String(value ?? ""),"Текущее значение ("+(value || "не задано")+")"]);
    choices = [...choices,["__other__","Другой код…"]];
  }
  if (key === "visibility") choices = [["public","Для всех"],["unlisted","Без отображения в общих лентах"],["private","Только подписчики"]];
  if (key === "timeline") choices = [["home","Личная лента"],["list","Список"],["tag","Хэштег"],["public","Общая лента"],["local","Локальная лента сервера"]];
  if (key === "period") choices = [["day","День"],["month","Месяц"],["provider","По условиям сервиса"]];
  if (key === "method") choices = [["GET","Получение данных"],["POST","Отправка запроса"]];
  if (key === "type" && parts[0] === "telegram")
    choices = [
      ["channel", "Канал"],
      ["supergroup", "Супергруппа"],
      ["private", "Личные сообщения"],
      ["group", "Обычная группа"],
    ];
  if (key === "type" && parts[0] === "news_sources")
    choices = [
      ["rss", "RSS-лента"],
      ["json", "JSON API"],
    ];
  if (full === "schedule.timezone") {
    input=node("input",{id,type:"time",step:"60"});
    input.value=localClock(value);
    input.onchange=()=>{
      try {
        const zone=zoneFromClock(input.value,new Date(),[value,Intl.DateTimeFormat().resolvedOptions().timeZone]);
        setValue(parts,zone);
        input.value=localClock(zone);
      }catch(error){window.alert(error.message);input.value=localClock(parts.reduce((obj,k)=>obj?.[k],config));}
    };
  } else if (choices) {
    if (
      full === "schedule.timezone" &&
      !choices.some(([option]) => option === value)
    ) {
      choices = [
        [value, window.PanelFields.labelForTimezone(value)],
        ...choices,
      ];
    }
    input = node("select", { id });
    for (const [v, label] of choices)
      input.append(node("option", { value: v }, label));
    input.value = value;
    input.onchange = () => {
      if (localeField && input.value === "__other__") {
        const old = parts.reduce((obj,k)=>obj?.[k],config);
        const custom = window.prompt(key==="language"?"Код языка из двух букв":"Код страны из двух букв",old || "");
        if (!custom || !/^[a-z]{2}$/i.test(custom.trim())) { input.value=old; return; }
        const code=key==="country"&&parts[1]==="google_news"?custom.trim().toUpperCase():custom.trim().toLowerCase();
        if (![...input.options].some(o=>o.value===code)) input.insertBefore(node("option",{value:code},"Другой код ("+code+")"),input.lastChild);
        input.value=code;
      }
      setValue(parts, input.value);
      if (full === "ai.provider") {
        const provider = input.value;
        config[provider].enabled = true;
        show(current);
      }
    };
  } else if (typeof value === "boolean") {
    input = node("input", { id, type: "checkbox", role: "switch" });
    input.checked = value;
    input.setAttribute("aria-checked", String(value));
    input.onchange = () => {
      setValue(parts, input.checked);
      input.setAttribute("aria-checked", String(input.checked));
      if (key === "enabled" && ["news_sources","backup_ai","publication","images"].includes(parts[0])) show(current);
    };
  } else if (
    Array.isArray(value) &&
    full === "news_sources.newsapi.categories"
  ) {
    input = node("div", { id, class: "check-grid" });
    for (const [category, label] of window.PanelFields.newsApiCategories) {
      const option = node("label", { class: "check-option" }),
        box = node("input", { type: "checkbox", value: category });
      box.checked = value.includes(category);
      box.onchange = () =>
        setValue(
          parts,
          [...input.querySelectorAll("input:checked")].map(
            (item) => item.value,
          ),
        );
      option.append(box, node("span", {}, label));
      input.append(option);
    }
  } else if (key === "note") {
    input=node("textarea",{id,rows:3});
    input.value=value||"";
    input.oninput=()=>setValue(parts,input.value);
  } else if (Array.isArray(value)) {
    input = node("textarea", { id });
    input.value = value.join("\n");
    input.oninput = () =>
      setValue(
        parts,
        input.value
          .split(/[,\n]+/)
          .map((v) => v.trim())
          .filter(Boolean),
      );
  } else {
    const hidden = secret(key),
      numeric =
        typeof value === "number" ||
        key.endsWith("usd_per_million") ||
        key === "temperature";
    input = node("input", {
      id,
      type: hidden ? "password" : numeric ? "number" : "text",
      autocomplete: hidden ? "new-password" : "off",
    });
    if (numeric) input.step = "any";
    input.value = value ?? "";
    input.oninput = () =>
      setValue(
        parts,
        numeric
          ? input.value === ""
            ? null
            : Number(input.value)
          : input.value,
      );
    if (hidden && secrets.has(full))
      input.placeholder = "Ключ сохранён — оставь пустым";
  }
  if (LOCKED.has(full)) {
    input.disabled = true;
    input.classList.add("readonly");
  }
  const help = node(
    "p",
    { class: "help", id: id + "-help" },
    meta[1] +
      (secret(key) && secrets.has(full)
        ? " Ключ сохранён. Пустое поле оставляет его, «-» удаляет."
        : ""),
  );
  input.setAttribute?.("aria-describedby", id + "-help");
  copy.append(help);
  if (full === "telegram.footer_text")
    control.append(
      window.PanelEditor.createHtmlEditor(value, (newValue) =>
        setValue(parts, newValue),
      ),
    );
  else if (typeof value === "boolean") {
    const toggle = node("label", { class: "toggle", for: id });
    toggle.append(input, node("span", {}, value ? "Включено" : "Выключено"));
    const handler = input.onchange;
    input.onchange = () => {
      toggle.lastChild.textContent = input.checked ? "Включено" : "Выключено";
      handler();
    };
    control.append(toggle);
  } else if (key === "page_size" && parts[0] === "news_sources") {
    const presets = node("div",{class:"sample-presets"});
    const values = parts[1]==="currents"?[5,10,20,30,50]:parts[1] === "gnews" ? [5,10,20,50,100] : [10,20,30,50,100];
    input.min="1";
    input.max=parts[1]==="currents"?"50":"100";
    input.step="1";
    const sync = () => {
      for(const button of presets.children) {
        const selected=Number(button.dataset.value)===Number(input.value);
        button.classList.toggle("selected",selected);
        button.setAttribute("aria-pressed",String(selected));
      }
    };
    const change=input.oninput;
    input.oninput=()=>{sync();if(input.value!==""&&input.checkValidity())change();};
    for(const amount of values) {
      const button=node("button",{type:"button",class:"secondary"},String(amount));
      button.dataset.value=String(amount);
      button.onclick=()=>{input.value=String(amount);input.oninput();};
      presets.append(button);
    }
    sync();
    control.append(presets,input);
  } else control.append(input);
  if (key === "model" && ["custom","openai","gemini","backup_ai"].includes(parts[0])) {
    const provider = parts[0];
    const rows = node("div",{class:"model-rows"});
    const results = node("div",{class:"model-results"});
    let values = [...new Set((config[provider].models || []).filter(m=>m!==input.value))];
    let refreshCatalog = ()=>{};
    const saveModels = () => {
      setValue([provider,"models"],[...new Set(values.map(m=>m.trim()).filter(m=>m&&m!==input.value))]);
      refreshCatalog();
    };
    const renderRows = () => {
      rows.replaceChildren();
      values.forEach((model,i)=>{
        const row=node("div",{class:"model-row"});
        const field=node("input",{type:"text",placeholder:"Название модели",autocomplete:"off","aria-label":"Дополнительная модель "+(i+1)});
        field.value=model;
        field.oninput=()=>{values[i]=field.value;saveModels();};
        const up=node("button",{type:"button",class:"secondary","aria-label":"Поднять модель"},"↑");
        up.disabled=i===0;
        up.onclick=()=>{[values[i-1],values[i]]=[values[i],values[i-1]];saveModels();renderRows();};
        const remove=node("button",{type:"button",class:"secondary","aria-label":"Удалить модель"},"×");
        remove.onclick=()=>{values.splice(i,1);saveModels();renderRows();};
        row.append(field,up,remove);rows.append(row);
      });
      if(!values.length)rows.append(node("p",{class:"help"},"Дополнительных моделей нет."));
      add.disabled=values.length>=100;
    };
    const add=node("button",{type:"button",class:"secondary"},"＋ Добавить модель");
    add.onclick=()=>{if(values.length>=100)return;values.push("");renderRows();rows.querySelectorAll("input")[values.length-1]?.focus();};
    const originalInput=input.oninput;
    input.oninput=(event)=>{originalInput?.call(input,event);saveModels();};
    const load=node("button",{type:"button",class:"secondary"},"Получить список моделей");
    load.onclick=async()=>{
      load.disabled=true;results.textContent="Загрузка…";
      try{
        const data=await api("/api/test/models",{config,provider});
        const search=node("input",{type:"search",placeholder:"Поиск модели"});
        const list=node("div",{class:"model-catalog"});
        const count=node("p",{class:"help"});
        const render=()=>{
          list.replaceChildren();
          const selected=new Set(values.map(m=>m.trim()).filter(Boolean));
          count.textContent="Доступно: "+data.models.length+" · Выбрано дополнительных: "+selected.size;
          for(const model of data.models.filter(m=>m.toLowerCase().includes(search.value.toLowerCase()))){
            const label=node("label",{class:"check-option"});
            const check=node("input",{type:"checkbox"});
            check.checked=model===input.value||selected.has(model);
            check.disabled=model===input.value;
            check.onchange=()=>{
              if(check.checked){if(values.length>=100){check.checked=false;return;}values.push(model);}
              else values=values.filter(m=>m.trim()!==model);
              saveModels();renderRows();
            };
            label.append(check,node("span",{},model+(model===input.value?" (основная)":"")));list.append(label);
          }
        };
        refreshCatalog=render;search.oninput=render;
        results.replaceChildren(count,search,list);render();
      }catch(error){results.textContent=error.message;}finally{load.disabled=false;}
    };
    renderRows();
    control.append(node("p",{class:"help"},"Дополнительные модели используются при ошибке основной. Каждая модель — отдельная строка."),rows,add,load,results);
  }
  if (full === "telegram.bot_token") {
    const state = node(
      "span",
      { class: "validation-state" },
      "Введите токен для проверки",
    );
    control.append(state);
    input.oninput = () => {
      setValue(parts, input.value);
      input.classList.remove("valid", "invalid");
      state.textContent = "Проверяем…";
      clearTimeout(testTimer);
      testTimer = setTimeout(() => testTelegram(input, state), 700);
    };
  }
  field.append(copy, control);
  parent.append(field);
}
function jsonInput(value, parts, parent) {
  const area = node("textarea");
  area.value = JSON.stringify(value, null, 2);
  area.setAttribute("aria-label", "JSON параметров источника");
  area.oninput = () => {
    try {
      const parsed = JSON.parse(area.value);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
        throw new Error();
      setValue(parts, parsed);
      area.setCustomValidity("");
      invalidJSON.delete(parts.join("."));
    } catch {
      invalidJSON.add(parts.join("."));
      area.setCustomValidity("Нужен корректный JSON-объект");
    }
  };
  parent.append(area);
}
