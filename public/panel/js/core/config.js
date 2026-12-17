async function loadConfig() {
  invalidJSON.clear();
  const data = await api("/api/config");
  config = data.config;
  secrets = new Set(data.secrets);
  csrf = data.csrf;
  revision = data.revision;
  markDirty(false);
  config.monitoring ??= {};
  for (const name of ["custom", "backup_ai"])
    config.monitoring[name] ??= {
      input_usd_per_million: null,
      output_usd_per_million: null,
    };
  $("login").hidden = true;
  $("app").hidden = false;
  setSetupMode(data.status.setup === true);
  show(setupRequired ? (setupSteps.includes(current) ? current : "telegram") : current);
  await refresh();
}
async function save(activate) {
  if (saveInFlight) {
    pendingSave = typeof activate === "boolean" ? activate : "auto";
    return;
  }
  if (invalidJSON.size) {
    if (typeof activate === "boolean")
      message("Исправь JSON параметров источника перед сохранением.", true);
    return;
  }
  for (const input of $("fields").querySelectorAll("textarea"))
    if (!input.reportValidity()) return;
  saveInFlight = true;
  const generation = editGeneration;
  const buttons = [$("activate"), $("saveDraft"), $("setupNext"), $("setupBack")];
  buttons.forEach((b) => (b.disabled = true));
  try {
    const payload = { config, revision };
    if (typeof activate === "boolean") payload.activate = activate;
    const result = await api("/api/config", payload);
    revision = result.revision || revision;
    if (generation === editGeneration) markDirty(false);
    if (typeof activate === "boolean") {
      if (result.reauth) { location.reload(); return; }
      message(result.message);
      await loadConfig();
      if (!setupRequired) show("overview");
    }
  } catch (e) {
    $("saveStatus").textContent = "Не удалось сохранить";
    if (typeof activate === "boolean") message(e.message, true);
  } finally {
    saveInFlight = false;
    buttons.forEach((b) => (b.disabled = false));
    if (pendingSave !== null) {
      const next = pendingSave;
      pendingSave = null;
      setTimeout(() => save(next === "auto" ? undefined : next), 0);
    }
  }
}

const portableSections=["digest","schedule","images","ai","monitoring"];
function portableSettings(source){
  const out={};
  for(const key of portableSections){
    if(!source[key])continue;
    out[key]={};
    for(const [name,value] of Object.entries(source[key])){
      if(/key|token|password|secret|authorization/i.test(name)&&!["keywords","exclude_keywords","urgent_keywords"].includes(name))continue;
      if(value===null||["string","number","boolean"].includes(typeof value)||Array.isArray(value)&&value.every(x=>typeof x==="string"))out[key][name]=value;
    }
  }
  return out;
}
function renderSettingsTransfer(parent){
  const group=node("div",{class:"group"});
  const exp=node("button",{type:"button",class:"secondary"},"Экспорт настроек");
  const imp=node("button",{type:"button",class:"secondary"},"Импорт настроек");
  const file=node("input",{type:"file",accept:".json,application/json"});file.hidden=true;
  exp.onclick=()=>{const blob=new Blob([JSON.stringify({format:"news-digest-settings",version:1,settings:portableSettings(config)},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="news-digest-settings.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  imp.onclick=()=>file.click();
  file.onchange=async()=>{try{const selected=file.files[0];if(!selected)return;if(selected.size>1000000)throw Error("Файл слишком большой");const data=JSON.parse(await selected.text());if(data.format!=="news-digest-settings"||data.version!==1||!data.settings)throw Error("Неверный формат настроек");const incoming=portableSettings(data.settings);if(!confirm("Импортировать настройки? Токены и пароли не изменятся."))return;for(const [section,values] of Object.entries(incoming))for(const [key,value] of Object.entries(values)){if(Object.hasOwn(config[section]||{},key)&&key!=="__proto__"&&key!=="constructor"&&key!=="prototype")setValue([section,key],value);}show(current);message("Настройки импортированы. Проверь и примени изменения.");}catch(error){message(error.message,true);}finally{file.value="";}};
  group.append(node("h2",{},"Импорт и экспорт"),node("p",{class:"help"},"Перенос параметров дайджеста, расписания и ИИ без ключей и паролей."),exp,imp,file);parent.append(group);
}
