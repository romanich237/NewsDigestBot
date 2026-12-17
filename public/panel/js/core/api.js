function node(tag, attrs = {}, text) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") el.className = value;
    else el.setAttribute(key, value);
  }
  if (text !== undefined) el.textContent = text;
  return el;
}
function message(text, error = false) {
  $("message").textContent = text;
  $("message").className = error ? "error" : "";
  $("message").hidden = false;
  window.scrollTo({
    top: 0,
    behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      ? "auto"
      : "smooth",
  });
}
async function api(url, data) {
  const r = await fetch(url, {
    method: data ? "POST" : "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: data ? JSON.stringify(data) : undefined,
  });
  let result;
  const raw = await r.text();
  try { result = JSON.parse(raw); }
  catch {
    if (r.status === 401) {
      $("app").hidden = true;
      $("login").hidden = false;
    }
    const explanation = [502,503,504].includes(r.status)
      ? "Сервер временно недоступен или превышено время ожидания. Проверь статус выпуска перед повторной публикацией."
      : "Сервер вернул ответ вместо данных JSON.";
    throw new Error(explanation + " (HTTP " + r.status + ")");
  }
  if (r.status === 401) {
    $("app").hidden = true;
    $("login").hidden = false;
  }
  if (!r.ok)
    throw new Error([result.error, ...(result.errors || [])].join("\n"));
  return result;
}
function markDirty(value = true) {
  dirty = value;
  if (value) editGeneration++;
  $("saveStatus").textContent = value
    ? "Сохраняем черновик…"
    : "Все изменения сохранены";
  document.querySelector(".savebar").classList.toggle("dirty", value);
  if (value) {
    clearTimeout(autoSaveTimer);
    if (!setupRequired) autoSaveTimer = setTimeout(() => save(), 1200);
  }
}
function setValue(parts, value) {
  markDirty();
  let at = config;
  for (const part of parts.slice(0, -1)) at = at[part];
  at[parts.at(-1)] = value;
}
