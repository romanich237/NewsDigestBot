async function renderAssistant(){
  const root=$("fields");
  const shell=node("div",{class:"assistant-shell"});
  const toolbar=node("div",{class:"assistant-toolbar"});
  const toolbarCopy=node("div",{class:"assistant-toolbar-copy"});
  toolbarCopy.append(node("strong",{},"Помощник редакции"),node("span",{},"Изменения применяются только после подтверждения"));
  const clear=node("button",{type:"button",class:"secondary assistant-clear"},"Очистить чат");
  toolbar.append(toolbarCopy,clear);

  const log=node("div",{class:"assistant-log",role:"log","aria-live":"polite"});
  const input=node("textarea",{placeholder:"Напишите, что нужно изменить…",rows:1,maxlength:6000,"aria-label":"Сообщение"});
  const send=node("button",{type:"button",class:"assistant-send"},"Отправить");
  const composer=node("div",{class:"assistant-composer"});
  composer.append(input,send);
  shell.append(toolbar,log,composer);
  root.append(shell);

  const scrollBottom=()=>requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;});
  const add=(role,content,metrics)=>{
    empty?.remove();
    const bubble=node("div",{class:"assistant-bubble "+(role==="user"?"assistant-user":"assistant-answer")},content);
    if(metrics){
      const seconds=(Number(metrics.durationMs||0)/1000).toLocaleString("ru-RU",{maximumFractionDigits:2});
      const usage=metrics.local?"Без запроса к ИИ":metrics.cached?"Из кэша · без новых токенов":metrics.known?`${Number(metrics.total||0).toLocaleString("ru-RU")} токенов`:"Расход токенов не передан API";
      bubble.append(node("div",{class:"assistant-metrics"},seconds+" с · "+usage));
    }
    log.append(bubble);scrollBottom();
  };
  const submitSuggestion=text=>{input.value=text;input.dispatchEvent(new Event("input"));input.focus();};

  const empty=node("div",{class:"assistant-empty"});
  empty.append(node("h2",{},"Что настроим?"),node("p",{},"Опишите результат обычными словами. Ассистент покажет план и ничего не изменит без вашего подтверждения."));
  const suggestions=node("div",{class:"assistant-suggestions"});
  for(const text of ["Что ты умеешь?","Сделай новости интереснее","Настрой публикации раз в час","Используй только Telegram-каналы"]){
    const button=node("button",{type:"button",class:"secondary assistant-suggestion"},text);
    button.onclick=()=>submitSuggestion(text);
    suggestions.append(button);
  }
  empty.append(suggestions);

  send.disabled=true;clear.disabled=true;
  try{
    const saved=await api("/api/assistant/history");
    assistantHistory.splice(0,assistantHistory.length,...saved.history);
  }catch(error){add("assistant",error.message);}
  if(current!=="assistant"||!clear.isConnected)return;

  assistantHistory.forEach(item=>add(item.role,item.content,item.metrics));
  if(!assistantHistory.length)log.append(empty);
  send.disabled=false;clear.disabled=false;

  clear.onclick=async()=>{
    if(!assistantHistory.length)return;
    if(!confirm("Удалить всю историю переписки?"))return;
    clear.disabled=true;
    try{
      await api("/api/assistant/history/clear",{});
      assistantHistory.length=0;
      show("assistant");
    }catch(error){add("assistant",error.message);clear.disabled=false;}
  };

  const resize=()=>{
    input.style.height="auto";
    input.style.height=Math.min(150,Math.max(48,input.scrollHeight))+"px";
  };
  input.addEventListener("input",resize);
  input.addEventListener("keydown",event=>{
    if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing){
      event.preventDefault();
      if(!send.disabled)send.click();
    }
  });

  send.onclick=async()=>{
    const message=input.value.trim();
    if(!message)return;
    if(dirty||saveInFlight){add("assistant","Дождись сохранения настроек.");return;}
    send.disabled=true;clear.disabled=true;send.textContent="Ожидание…";
    input.value="";resize();add("user",message);
    const waiting=node("div",{class:"assistant-waiting",role:"status"},"Готовлю ответ…");
    log.append(waiting);scrollBottom();
    const expected=revision;
    try{
      const result=await api("/api/assistant",{message,history:assistantHistory.slice(-12),revision:expected});
      assistantHistory.push({role:"user",content:message},{role:"assistant",content:result.reply,metrics:result.metrics});
      waiting.remove();add("assistant",result.reply,result.metrics);
      if(result.changes.length){
        const plan=node("div",{class:"assistant-plan"});
        const list=node("div",{class:"assistant-plan-list"});
        const actions=node("div",{class:"assistant-plan-actions"});
        const apply=node("button",{type:"button"},"Применить");
        const cancel=node("button",{type:"button",class:"secondary"},"Отменить");
        plan.append(node("div",{class:"assistant-plan-title"},"Предлагаемые изменения"),list);
        const labels={
          "telegram.posting_enabled":"Публикации в Telegram",
          "telegram.disable_web_page_preview":"Превью ссылок",
          "telegram.interactive_enabled":"Интерактив под постами",
          "telegram.post_buttons_enabled":"Кнопки под постами",
          "digest.editor_prompt":"Инструкция редактора",
          "digest.emoji_enabled":"Эмодзи в публикациях",
          "digest.emoji_max":"Максимум эмодзи",
          "digest.emoji_premium":"Премиум-эмодзи",
          "digest.show_source":"Показывать источник",
          "digest.keywords":"Темы новостей",
          "digest.exclude_keywords":"Исключённые темы",
          "digest.quality_review":"Проверка качества",
          "digest.verify_sources":"Проверка источников",
          "digest.interest_enabled":"Оценка интересности",
          "digest.min_interest":"Минимальная интересность",
          "digest.importance_enabled":"Рейтинг важности",
          "digest.semantic_duplicates":"Семантические дубликаты",
          "digest.event_updates":"Развитие событий",
          "schedule.quiet_enabled":"Тихие часы",
          "schedule.quiet_start":"Начало тихих часов",
          "schedule.quiet_end":"Конец тихих часов",
          "schedule.urgent_enabled":"Срочные новости",
          "news_sources.source_mode":"Режим источников",
          "news_sources.telegram.channels":"Telegram-каналы",
          "news_sources.telegram.enabled":"Получение новостей из Telegram",
          "news_sources.rss_feeds":"RSS-ленты",
          "images.enabled":"Изображения",
          "images.original_images":"Оригинальные изображения",
          "images.open_sources":"Открытые изображения"
        };
        const display=value=>typeof value==="boolean"?(value?"Включено":"Выключено"):value==null||value===""?"Не задано":Array.isArray(value)?value.map(item=>typeof item==="object"?JSON.stringify(item):String(item)).join(", "):typeof value==="object"?JSON.stringify(value):String(value);
        for(const change of result.changes){
          const row=node("div",{class:"assistant-change"});
          row.append(node("strong",{},labels[change.path]||change.path));
          const values=node("div",{class:"assistant-change-values"});
          values.append(node("div",{class:"assistant-plan-old"},"Было: "+display(change.old)),node("div",{},"Будет: "+display(change.value)));
          row.append(values);list.append(row);
        }
        actions.append(apply,cancel);plan.append(actions);log.append(plan);scrollBottom();
        cancel.onclick=()=>plan.remove();
        apply.onclick=async()=>{
          if(revision!==expected||dirty||saveInFlight){add("assistant","Настройки уже изменились. Запросите новый план.");return;}
          apply.disabled=true;cancel.disabled=true;
          try{
            const next=structuredClone(config);
            for(const change of result.changes){
              let target=next;
              const keys=change.path.split(".");
              for(const key of keys.slice(0,-1))target=target[key];
              target[keys.at(-1)]=change.value;
            }
            await api("/api/config",{config:next,revision:expected});
            plan.remove();
            assistantHistory.push({role:"assistant",content:"Изменения применены."});
            add("assistant","Готово, изменения применены.");
            await loadConfig();
          }catch(error){add("assistant",error.message);apply.disabled=false;cancel.disabled=false;}
        };
      }
    }catch(error){add("assistant",error.message);}
    finally{waiting.remove();send.disabled=false;clear.disabled=false;send.textContent="Отправить";input.focus();}
  };
  const resizeShell=()=>{
    if(!shell.isConnected){
      window.removeEventListener("resize",resizeShell);
      window.visualViewport?.removeEventListener("resize",resizeShell);
      return;
    }
    const viewport=window.visualViewport?.height||window.innerHeight;
    shell.style.height=Math.max(320,viewport-shell.getBoundingClientRect().top-12)+"px";
  };
  resizeShell();
  window.addEventListener("resize",resizeShell);
  window.visualViewport?.addEventListener("resize",resizeShell);
  input.focus();scrollBottom();
}
