async function renderAssistant(){
  const root=$("fields"), log=node("div",{class:"assistant-log",role:"log","aria-live":"polite"}), input=node("textarea",{placeholder:"Напишите сообщение…",rows:2,maxlength:3000,"aria-label":"Сообщение"}), send=node("button",{type:"button",class:"assistant-send"},"Отправить");
  const composer=node("div",{class:"assistant-composer"}), chat=node("div",{class:"assistant-chat"});
  const empty=node("div",{class:"assistant-empty"},"Чем могу помочь? Например, попросите изменить расписание или добавить источник новостей.");
  const add=(role,content,metrics)=>{empty.remove();const p=node("div",{class:"assistant-bubble "+(role==="user"?"assistant-user":"assistant-answer")},content);if(metrics){const seconds=(metrics.durationMs/1000).toLocaleString("ru-RU",{maximumFractionDigits:2});const usage=metrics.local?"0 токенов":metrics.cached?"Из кэша · 0 новых токенов":metrics.known?`${Number(metrics.total).toLocaleString("ru-RU")} токенов`:"API не вернул полный расход токенов";p.append(node("div",{class:"assistant-metrics"},seconds+" с · "+usage));}log.append(p);log.scrollTop=log.scrollHeight;};
  send.disabled=true;
  const clear=node("button",{type:"button",class:"secondary"},"Очистить историю");
  clear.disabled=true;
  root.append(clear);
  try {const saved=await api("/api/assistant/history");assistantHistory.splice(0,assistantHistory.length,...saved.history);}
  catch(e){add("assistant",e.message);}
  if(current!=="assistant"||!clear.isConnected)return;
  send.disabled=false;clear.disabled=false;
  clear.onclick=async()=>{if(!confirm("Удалить всю историю переписки?"))return;try{await api("/api/assistant/history/clear",{});assistantHistory.length=0;show("assistant");}catch(e){add("assistant",e.message);}};
  assistantHistory.forEach(x=>add(x.role,x.content,x.metrics));
  if(!assistantHistory.length)log.append(empty);
  composer.append(input,send);chat.append(log,composer);root.append(chat);
  input.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!send.disabled)send.click();}});
  send.onclick=async()=>{
    const message=input.value.trim();if(!message)return;
    if(dirty||saveInFlight){add("assistant","Дождись сохранения настроек.");return;}
    send.disabled=true;clear.disabled=true;send.textContent="Ожидание…";input.value="";add("user",message);
    const waiting=node("div",{class:"assistant-waiting",role:"status"},"Ассистент готовит ответ…");log.append(waiting);log.scrollTop=log.scrollHeight;
    const expected=revision;
    try{
      const result=await api("/api/assistant",{message,history:assistantHistory.slice(-8),revision:expected});
      assistantHistory.push({role:"user",content:message},{role:"assistant",content:result.reply,metrics:result.metrics});

      waiting.remove();add("assistant",result.reply,result.metrics);
      if(result.changes.length){
        const plan=node("div",{class:"assistant-plan"}), apply=node("button",{type:"button"},"Применить"), cancel=node("button",{type:"button",class:"secondary"},"Отменить");
        for(const c of result.changes)plan.append(node("p",{},c.path+": "+JSON.stringify(c.old)+" → "+JSON.stringify(c.value)));
        plan.append(apply,cancel);log.append(plan);
        cancel.onclick=()=>plan.remove();
        apply.onclick=async()=>{
          if(revision!==expected||dirty||saveInFlight){add("assistant","Настройки изменились. Запроси новый план.");return;}
          apply.disabled=true;
          try{
            const next=structuredClone(config);
            for(const c of result.changes){let target=next;const keys=c.path.split(".");for(const k of keys.slice(0,-1))target=target[k];target[keys.at(-1)]=c.value;}
            await api("/api/config",{config:next,revision:expected});
            plan.remove();assistantHistory.push({role:"assistant",content:"Изменения сохранены."});await loadConfig();
          }catch(e){add("assistant",e.message);apply.disabled=false;}
        };
      }
    }catch(e){add("assistant",e.message);}finally{waiting.remove();send.disabled=false;clear.disabled=false;send.textContent="Отправить";}
  };
}

