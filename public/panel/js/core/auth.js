$("loginForm").onsubmit = async (event) => {
  event.preventDefault();
  const button=$("loginForm").querySelector("button[type=submit]");
  if(button.disabled)return;
  button.disabled=true;
  try {
    const result = await api("/api/login", { password: $("password").value });
    $("password").value = "";
    if(result.pending){
      $("loginLink").href=result.link;
      $("loginCode").textContent=result.code;
      $("loginSecond").hidden=false;
      const until=Date.now()+300000;
      while(Date.now()<until){
        await new Promise(resolve=>setTimeout(resolve,2000));
        const state=await api("/api/login/confirm",{});
        if(state.ok){csrf=state.csrf; $("loginSecond").hidden=true; await loadConfig(); return;}
        if(state.state!=="pending")throw new Error("Вход отклонён или срок ссылки истёк");
      }
      throw new Error("Срок ссылки истёк");
    }
    csrf = result.csrf;
    await loadConfig();
  } catch (e) {
    $("loginError").textContent = e.message;
  } finally { button.disabled=false; $("loginSecond").hidden=true; }
};
$("logout").onclick = async () => {
  try {
    await api("/api/logout", {});
  } finally {
    location.reload();
  }
};
