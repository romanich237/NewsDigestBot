$("setupBack").onclick = () => show(setupSteps[Math.max(0, setupSteps.indexOf(current)-1)]);
$("setupNext").onclick = async () => {
  const index = setupSteps.indexOf(current);
  const issue = setupIssue();
  if (issue) { message(issue,true); return; }
  if (index < setupSteps.length - 1) {
    show(setupSteps[index + 1]);
    window.scrollTo(0, 0);
    return;
  }
  await save(true);
};
$("activate").onclick = () => save(true);
$("saveDraft").onclick = () => save();
$("refresh").onclick = refresh;
for (const button of document.querySelectorAll("[data-update-check]")) {
  button.onclick = async () => {
    const buttons = [...document.querySelectorAll("[data-update-check]")];
    buttons.forEach(b => { b.disabled = true; b.textContent = "Проверяем…"; });
    try {
      const result = await api("/api/update/check", {});
      message(result.updateAvailable
        ? "Доступно обновление (" + result.available.slice(0,8) + "). " + (config.updates?.enabled !== false && config.updates?.autoInstall !== false ? "Автообновление может установить его по расписанию. Ручная проверка установку не запускает." : "Автоматическая установка отключена.")
        : "Установлена актуальная версия.");
      await refresh();
    } catch (error) { message(error.message, true); }
    finally { buttons.forEach(b => { b.disabled = false; b.textContent = "Проверить обновления"; }); }
  };
}
$("runNow").onclick = async () => {
  if (
    !confirm(
      "Опубликовать новые новости первому активному получателю прямо сейчас?",
    )
  )
    return;
  $("runNow").disabled = true;
  try {
    const result = await api("/api/run", {});
    message("Выпуск запущен. Результат появится после завершения.");
    renderPublicationJob(result.job);
  } catch (e) {
    message(e.message, true);
  } finally {
    await refresh();
  }
};
$("openPrices").onclick = () => show("monitoring");
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
for (const [i, [id, label]] of SECTIONS.entries()) {
  const button = node("button", { type: "button" });
  button.append(
    node(
      "span",
      { class: "nav-index", "aria-hidden": "true" },
      String(i + 1).padStart(2, "0"),
    ),
    node("span", {}, id === "ai" ? "Модели и API" : label),
  );
  button.dataset.section = id;
  button.onclick = () => show(id);
  $("navigation").append(button);
  if (["images","updates","monitoring","web","publication"].includes(id)) button.classList.add("nav-extra");
  const option = node(
    "option",
    { value: id },
    id === "ai" ? "Модели и API" : label,
  );
  $("mobileNavigation").append(option);
}
$("navMore").onclick = () => {
  const expanded=$("navigation").classList.toggle("expanded");
  $("navMore").textContent=expanded?"Меньше настроек":"Другие настройки";
  $("navMore").setAttribute("aria-expanded",String(expanded));
};
$("mobileNavigation").onchange = () => show($("mobileNavigation").value);
function sectionFromPath(){const name=location.pathname.replace(/^\/+|\/+$/g,"");return SECTIONS.some(s=>s[0]===name)?name:"overview";}
current=sectionFromPath();
window.addEventListener("popstate",()=>{if(!$("app").hidden)show(sectionFromPath());else current=sectionFromPath();});
loadConfig().catch(() => {});
setInterval(() => {
  if (!$("app").hidden) refresh();
}, 15000);

