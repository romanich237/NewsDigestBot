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
