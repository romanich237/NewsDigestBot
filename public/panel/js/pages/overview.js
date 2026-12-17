function renderServerStats(server) {
  if (!server) return;
  const gib = value => (value / 1073741824).toLocaleString("ru-RU",{maximumFractionDigits:2}) + " ГиБ";
  const set = (name,percent,detail) => {
    const valid = Number.isFinite(percent);
    $(name+"Value").textContent = valid ? percent.toLocaleString("ru-RU",{maximumFractionDigits:1})+"%" : "—";
    $(name+"Bar").value = valid ? Math.min(100,Math.max(0,percent)) : 0;
    $(name+"Detail").textContent = detail;
  };
  const cpu = server.cpu || {};
  const cpuDetail = [cpu.model, Number.isInteger(cpu.cores) ? cpu.cores + " vCPU (логические процессоры)" : null].filter(Boolean).join(" · ");
  set("cpu",cpu.percent,cpuDetail || "Нет данных о процессоре");
  for (const name of ["ram","disk"]) {
    const item=server[name];
    set(name,item?.total>0?100*item.used/item.total:null,item?.total>0?gib(item.used)+" из "+gib(item.total):"Нет данных");
  }
  $("serverSampleTime").textContent = "Обновлено: " + new Date(server.sampledAt).toLocaleTimeString("ru-RU") + " · раз в минуту";
}
let lastPublicationResult = null;
function renderPublicationJob(job) {
  if (!job) return;
  if (job.state === "running") {
    $("runNow").disabled = true;
    $("runNow").textContent = "Готовится выпуск…";
  } else {
    $("runNow").textContent = "Опубликовать сейчас ↗";
    if (lastPublicationResult !== job.id) {
      lastPublicationResult = job.id;
      if (job.state === "done") message("Отправлено сообщений: " + job.sent);
      if (job.state === "failed") message(job.error || "Ошибка публикации", true);
    }
  }
}
function renderApiStatistics(stats, fallback) {
  const root = $("report");
  if (!stats) { root.textContent = fallback || "Нет данных"; return; }
  const num = v => Number(v||0).toLocaleString("ru-RU");
  const money = v => Number(v||0).toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:8});
  const el = (tag,cls,text) => node(tag,cls?{class:cls}:{},text);
  const card = (label,value,detail) => {
    const box=el("div","api-stat-card");
    box.append(el("span","",label),el("strong","",value),el("small","",detail));
    return box;
  };
  const totals=el("div","api-stat-grid");
  totals.append(card("Запросов",num(stats.totals.requests),"Все сервисы"),card("Токенов",num(stats.totals.tokens),"Входящие и исходящие"),card("Расходы","$"+money(stats.totals.usd),money(stats.totals.rub)+" ₽ · по заданным ценам"));
  const list=el("div","api-service-list");
  for(const s of stats.services) {
    const row=el("div","api-service-row");
    const info=el("div");
    info.append(el("strong","",s.name),el("small","",num(s.requests)+" запросов"));
    const tokens=el("div");
    tokens.append(el("span","",s.ai?num(s.total_tokens)+" токенов":"—"));
    if(s.ai) tokens.append(el("small","",num(s.prompt_tokens)+" вход / "+num(s.completion_tokens)+" выход"));
    const cost=el("div");
    cost.append(el("span","",s.ai?(s.priced?"$"+money(s.estimated_usd):"Цена не задана"):"—"));
    if(s.ai&&s.priced) cost.append(el("small","",money(s.estimated_rub)+" ₽"));
    row.append(info,tokens,cost);list.append(row);
  }
  if(!stats.services.length) list.append(el("p","","Пока нет запросов."));
  const budgets=el("div","api-stat-grid api-budget-grid");
  const b=stats.budget;
  budgets.append(card("Сегодня","$"+money(b.day),b.dayLimit?"Лимит $"+money(b.dayLimit):"Без лимита"),card("В этом месяце","$"+money(b.month),b.monthLimit?"Лимит $"+money(b.monthLimit):"Без лимита"));
  const quotas=el("div","api-quota-list");
  for(const q of stats.quotas) {
    const row=el("div","api-quota-row");
    const period={day:"за сутки",month:"за месяц",provider:"по тарифу"}[q.period]||"по тарифу";
    row.append(el("strong","",q.name),el("span","",(q.used===null?"—":num(q.used))+" / "+(q.limit?num(q.limit):"—")+" · "+period));
    if(q.used!==null&&q.limit>0) {
      const bar=node("progress",{max:100,value:Math.min(100,100*q.used/q.limit)});
      row.append(bar);
    }
    if(q.note) row.append(el("small","quota-note",q.note));
    quotas.append(row);
  }
  root.replaceChildren(totals,el("h3","","По сервисам"),list,el("h3","","Бюджет ИИ (UTC)"),budgets,el("h3","","Лимиты источников (UTC)"),quotas,el("p","api-stat-note","Расходы — расчёт по заданным ценам, а не баланс провайдера. "+(stats.unpriced?"Для некоторых моделей цена не задана. ":"")+"Лимиты считаются по локальным запросам бота."));
}
async function refresh() {
  try {
    const s = await api("/api/state");
    $("version").textContent = "v" + s.version;
    renderServerStats(s.server);
    $("connectionStatus").textContent = s.busy
      ? "Готовится выпуск"
      : s.ready
        ? "Бот работает"
        : "Публикации выключены";
    $("stateBadge").classList.toggle("ready", s.ready);
    $("stateTitle").textContent = s.setup
      ? "Заверши настройку бота"
      : s.ready
        ? "Бот включён"
        : "Бот остановлен";
    $("stateDescription").textContent =
      s.error ||
      (s.ready
        ? "Автопубликация включена. Можно изменить настройки или отправить выпуск вручную."
        : "Заполни настройки в разделах слева и нажми «Сохранить и включить бота». Публикации будут отправляться активным получателям по расписанию.");
    $("targetCount").textContent = s.targets;
    $("updateState").textContent = s.updates.error
      ? "Ошибка проверки"
      : s.updates.updateAvailable
        ? "Доступно обновление"
        : s.updates.checkedAt
          ? "Актуально"
          : "Ещё не проверено";
    renderApiStatistics(s.apiStatistics, s.report);
    $("runNow").disabled = !s.ready || s.busy || s.publicationJob?.state === "running";
    renderPublicationJob(s.publicationJob);
    if (!setupRequired) renderRoute();
  } catch (e) {
    if (!$("app").hidden) message(e.message, true);
  }
}
function renderRoute() {
  const feeds = config.news_sources || {},
    rss = feeds.rss_feeds?.length || 0,
    tg = feeds.telegram?.enabled ? feeds.telegram.channels?.length || 0 : 0,
    custom = (feeds.custom || []).filter((x) => x.enabled !== false).length,
    apis = ["newsapi", "gnews", "mediastack", "reddit", "mastodon", "google_news","hacker_news","currents"].filter(
      (k) => feeds[k]?.enabled,
    ).length,
    provider =
      config.ai?.provider || "custom",
    model = config[provider]?.model;
  const steps = [
    ["news", "Источники", `${rss} RSS · ${tg} TG · ${custom + apis} API / источников`],
    ["ai", "Обработка ИИ", model || "Выбери модель"],
    [
      "telegram",
      "Доставка",
      `${(config.telegram?.targets || []).filter((t) => t.enabled !== false).length} активных получателей`,
    ],
  ];
  $("connectionSteps").replaceChildren();
  steps.forEach(([id, label, value], i) => {
    const b = node("button", { type: "button", class: "route-step" });
    b.append(
      node("span", {}, "0" + (i + 1)),
      node("strong", {}, label),
      node("span", { class: "route-value" }, value),
    );
    b.onclick = () => show(id);
    $("connectionSteps").append(b);
  });
}
