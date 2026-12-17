async function testTelegram(input, state) {
  try {
    const result = await api("/api/test/telegram", { config });
    input.classList.add("valid");
    input.classList.remove("invalid");
    state.textContent = result.username
      ? `Токен действителен: @${result.username}`
      : "Токен действителен";
  } catch (error) {
    input.classList.add("invalid");
    input.classList.remove("valid");
    state.textContent = error.message;
  }
}
async function testLlm(button, provider = "custom") {
  button.disabled = true;
  button.textContent = "Проверяем модель…";
  try {
    const result = await api("/api/test/llm", { config, provider });
    message(`Подключение работает: ${result.provider} / ${result.model}`);
  } catch (error) {
    message(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Проверить модель";
  }
}
