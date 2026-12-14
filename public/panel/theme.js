"use strict";
(function () {
  const root = document.documentElement;
  let theme = "dark";
  try {
    const saved = localStorage.getItem("newsdigest.theme");
    if (saved === "light" || saved === "dark") theme = saved;
  } catch {}
  function apply(value) {
    theme = value;
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "dark" ? "#141b17" : "#eef2ef";
    for (const button of document.querySelectorAll("[data-theme-toggle]")) {
      button.textContent = theme === "dark" ? "Светлая тема" : "Тёмная тема";
      button.setAttribute("aria-label", "Включить " + (theme === "dark" ? "светлую" : "тёмную") + " тему");
    }
  }
  apply(theme);
  document.addEventListener("DOMContentLoaded", () => {
    apply(theme);
    for (const button of document.querySelectorAll("[data-theme-toggle]")) {
      button.addEventListener("click", () => {
        apply(theme === "dark" ? "light" : "dark");
        try { localStorage.setItem("newsdigest.theme", theme); } catch {}
      });
    }
  });
})();
