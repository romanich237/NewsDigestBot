#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/news-digest-bot"
SERVICE="news-digest-bot"
APP_USER="newsbot"
BACKUP_DIR="/var/backups/newsdigestbot"
SELF_PATH="$(readlink -f "$0")"

if [[ "${EUID}" -ne 0 ]]; then
  exec sudo -E bash "$SELF_PATH" "$@"
fi
if [[ ! -d "$APP_DIR" || ! -f "$APP_DIR/src/main.js" ]]; then
  echo "NewsDigestBot не найден в $APP_DIR"; exit 1
fi
if ! id "$APP_USER" >/dev/null 2>&1; then echo "Пользователь $APP_USER не найден."; exit 1; fi
command -v node >/dev/null 2>&1 || { echo "Node.js не найден."; exit 1; }

GREEN=$'\033[32m'; RED=$'\033[31m'; YELLOW=$'\033[33m'; CYAN=$'\033[36m'; RESET=$'\033[0m'
ok(){ printf '%s✓%s %s\n' "$GREEN" "$RESET" "$*"; }
warn(){ printf '%s!%s %s\n' "$YELLOW" "$RESET" "$*"; }
fail(){ printf '%s✗%s %s\n' "$RED" "$RESET" "$*"; }
line(){ printf '%s\n' '────────────────────────────────────────────────────────'; }
pause_menu(){ echo; read -r -p "Нажми Enter для возврата в меню..." _; }
active(){ systemctl is-active --quiet "$SERVICE"; }
version(){ node -p "require('$APP_DIR/package.json').version" 2>/dev/null || echo "неизвестно"; }

update_info(){
node - "$APP_DIR" <<'NODE'
const path=require("path"),{execFileSync}=require("child_process");
const root=process.argv[2];
const {readConfig}=require(path.join(root,"src/services/env_config"));
const {readJson,updateSettings}=require(path.join(root,"src/services/auto_updater"));
const settings=updateSettings(readConfig(path.join(root,".env")));
const url="https://github.com/"+settings.repository+".git";
const remote=execFileSync("git",["ls-remote",url,"refs/heads/"+settings.branch],{encoding:"utf8",timeout:30000,env:{...process.env,GIT_TERMINAL_PROMPT:"0"}}).trim().split(/\s+/)[0];
if(!/^[a-f0-9]{40}$/.test(remote||""))throw new Error("Не удалось получить коммит GitHub");
const installed=readJson(path.join(root,".updates/installed.json"));
console.log([installed?.revision||"-",remote,require(path.join(root,"package.json")).version,settings.repository,settings.branch].join("\t"));
NODE
}

check_updates(){
  echo "Проверяю GitHub..."
  local info current remote ver repo branch
  if ! info="$(update_info 2>&1)"; then fail "$info"; return 1; fi
  IFS=$'\t' read -r current remote ver repo branch <<< "$info"
  echo "Репозиторий: $repo"; echo "Ветка:       $branch"; echo "Версия:      $ver"
  echo "Установлено: ${current:0:8}"; echo "На GitHub:   ${remote:0:8}"
  if [[ "$current" == "$remote" ]]; then ok "Обновлений нет."
  else warn "Доступно обновление."; fi
}

install_update(){
  if ! active; then fail "Сервис остановлен. Сначала запусти его."; return 1; fi
  local info current remote ver repo branch old_pid new_pid installed state error start_epoch
  echo "Проверяю GitHub..."
  if ! info="$(update_info 2>&1)"; then fail "$info"; return 1; fi
  IFS=$'\t' read -r current remote ver repo branch <<< "$info"
  if [[ "$current" == "$remote" ]]; then ok "Установлена последняя версия."; return 0; fi
  old_pid="$(systemctl show -p MainPID --value "$SERVICE" 2>/dev/null || echo 0)"
  start_epoch="$(date +%s)"
  warn "Найдено обновление ${remote:0:8}. Настройки, база данных, домен и SSL сохраняются."
  echo "Передаю задачу штатному обновлятору..."
  runuser -u "$APP_USER" -- node - "$APP_DIR" "$remote" <<'NODE'
const path=require("path"),root=process.argv[2],revision=process.argv[3];
const {writeJson}=require(path.join(root,"src/services/auto_updater"));
const dir=path.join(root,".updates");
writeJson(path.join(dir,"force.json"),{revision,requestedAt:new Date().toISOString(),source:"manager.sh"});
writeJson(path.join(dir,"wake.json"),{requestedAt:Date.now(),source:"manager.sh"});
NODE
  # If no live updater owns the lock, start the normal worker immediately.
  worker_pid="$(node -e 'try{process.stdout.write(String(require(process.argv[1]).pid||""))}catch{}' "$APP_DIR/.updates/worker.lock/owner.json" 2>/dev/null || true)"
  if [[ ! -d "$APP_DIR/.updates/worker.lock" || -z "$worker_pid" ]] || ! kill -0 "$worker_pid" 2>/dev/null; then
    mkdir -p "$APP_DIR/logs"
    runuser -u "$APP_USER" -- env NEWS_UPDATER_CAN_RESTART=1 node "$APP_DIR/src/updater.js" >> "$APP_DIR/logs/manager-updater.log" 2>&1 &
  fi
  echo "Ожидаю завершения текущих задач и перезапуска..."
  for ((i=0;i<900;i++)); do
    installed="$(node -e 'try{process.stdout.write(require(process.argv[1]).revision||"")}catch{}' "$APP_DIR/.updates/installed.json" 2>/dev/null || true)"
    new_pid="$(systemctl show -p MainPID --value "$SERVICE" 2>/dev/null || echo 0)"
    state="$(node -e 'try{process.stdout.write(require(process.argv[1]).phase||"")}catch{}' "$APP_DIR/.updates/worker-state.json" 2>/dev/null || true)"
    error="$(node -e 'try{const x=require(process.argv[1]);if(Date.parse(x.errorAt||0)>=Number(process.argv[2])*1000)process.stdout.write(x.error||"")}catch{}' "$APP_DIR/.updates/status.json" "$start_epoch" 2>/dev/null || true)"
    if [[ "$installed" == "$remote" && "$new_pid" != "$old_pid" && "$new_pid" != "0" ]] && active; then
      ok "Обновление установлено, сервис снова работает."
      echo "Версия: $(version)"; echo "Коммит: ${remote:0:8}"; return 0
    fi
    if [[ -n "$error" && "$state" == "idle" ]]; then fail "Обновление не выполнено: $error"; journalctl -u "$SERVICE" -n 60 --no-pager; return 1; fi
    if (( i % 10 == 0 )); then printf "\rСостояние: %-12s ожидание: %3d сек." "${state:-ожидание}" "$i"; fi
    sleep 1
  done
  echo; fail "Истекло время ожидания. Проверь журнал: journalctl -u $SERVICE -n 100"
  return 1
}

restart_service(){
  if [[ -f "$APP_DIR/.updates/transaction.json" || -f "$APP_DIR/.updates/control.json" ]]; then fail "Сейчас выполняется обновление."; return 1; fi
  systemctl restart "$SERVICE"; sleep 2
  if active; then ok "Бот перезапущен."; else fail "Сервис не запустился."; systemctl status "$SERVICE" --no-pager -l; return 1; fi
}
start_service(){ systemctl start "$SERVICE"; sleep 2; if active; then ok "Бот запущен."; else fail "Не удалось запустить бот."; systemctl status "$SERVICE" --no-pager -l; return 1; fi; }
stop_service(){
  if [[ -f "$APP_DIR/.updates/transaction.json" ]]; then fail "Нельзя останавливать сервис во время установки обновления."; return 1; fi
  systemctl stop "$SERVICE"; ok "Бот остановлен."
}
show_status(){
  line
  echo "Сервис:       $SERVICE"
  echo "Состояние:    $(systemctl is-active "$SERVICE" 2>/dev/null || true)"
  echo "Автозапуск:   $(systemctl is-enabled "$SERVICE" 2>/dev/null || true)"
  echo "Версия:       $(version)"
  echo "PID:          $(systemctl show -p MainPID --value "$SERVICE" 2>/dev/null || echo 0)"
  echo "Перезапуски:  $(systemctl show -p NRestarts --value "$SERVICE" 2>/dev/null || echo 0)"
  if [[ -f "$APP_DIR/.updates/worker-state.json" ]]; then
    node - "$APP_DIR/.updates/worker-state.json" <<'NODE'
const fs=require("fs");try{const x=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));console.log("Обновлятор:   "+(x.phase||"неизвестно"));if(x.error)console.log("Ошибка:       "+x.error)}catch{}
NODE
  fi
  line; systemctl status "$SERVICE" --no-pager -l | head -n 18 || true
}
show_logs(){ journalctl -u "$SERVICE" -n 100 --no-pager; }
follow_logs(){ echo "Для выхода нажми Ctrl+C"; journalctl -u "$SERVICE" -f; }
diagnostics(){
  line; echo "ДИАГНОСТИКА СЕРВЕРА"; line
  echo "Дата:       $(date '+%d.%m.%Y %H:%M:%S %Z')"
  echo "Uptime:     $(uptime -p 2>/dev/null || uptime)"
  echo "CPU:        $(top -bn1 2>/dev/null | awk '/Cpu\(s\)/{print $2 "% user, " $4 "% system"}' | head -n1)"
  echo "RAM:        $(free -h | awk '/Mem:/{print $3 " / " $2}')"
  echo "Диск:       $(df -h "$APP_DIR" | awk 'NR==2{print $3 " / " $2 " (" $5 ")"}')"
  echo "Node.js:    $(node --version)"
  echo "npm:        $(npm --version 2>/dev/null || echo недоступен)"
  echo "Приложение: $(version)"
  echo "systemd:    $(systemctl is-active "$SERVICE" 2>/dev/null || true)"
  echo "Nginx:      $(systemctl is-active nginx 2>/dev/null || echo не установлен)"
  if command -v nginx >/dev/null 2>&1; then nginx -t >/dev/null 2>&1 && ok "Nginx: конфигурация корректна." || fail "Nginx: ошибка конфигурации."; fi
  line
}
create_backup(){
  mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
  local stamp archive; stamp="$(date +%Y%m%d-%H%M%S)"; archive="$BACKUP_DIR/manager-$stamp.tar.gz"
  local files=()
  [[ -f "$APP_DIR/.env" ]] && files+=(".env")
  [[ -f "$APP_DIR/config.json" ]] && files+=("config.json")
  [[ -d "$APP_DIR/data" ]] && files+=("data")
  while IFS= read -r -d '' file; do files+=("$file"); done < <(find "$APP_DIR" -maxdepth 3 -type f \( -name '*.db' -o -name '*.sqlite' -o -name '*.sqlite3' \) -not -path "$APP_DIR/node_modules/*" -not -path "$APP_DIR/.updates/*" -printf '%P\0')
  if (("${#files[@]}"==0)); then warn "Нет файлов для резервирования."; return 1; fi
  tar -czf "$archive" -C "$APP_DIR" "${files[@]}"; chmod 600 "$archive"
  ok "Резервная копия: $archive"
}
rollback_update(){
  local rollback="$APP_DIR/.updates/rollback.json"
  if [[ ! -f "$rollback" || ! -d "$APP_DIR/.updates/backup" ]]; then fail "Нет доступной копии предыдущей версии."; return 1; fi
  if [[ -d "$APP_DIR/.updates/worker.lock" ]]; then fail "Обновлятор занят. Повтори позже."; return 1; fi
  warn "Будет восстановлена предыдущая версия приложения."
  read -r -p "Продолжить? [y/N]: " answer
  [[ "$answer" =~ ^([yYдД])$ ]] || return 0
  systemctl stop "$SERVICE"
  if ! node - "$APP_DIR" <<'NODE'
const path=require("path"),fs=require("fs"),root=process.argv[2];
const {readJson,writeJson,recoverUpdate}=require(path.join(root,"src/services/auto_updater"));
const dir=path.join(root,".updates"),saved=readJson(path.join(dir,"rollback.json"));
if(!saved||!Array.isArray(saved.affected)||!Array.isArray(saved.existed))throw new Error("Файл отката повреждён");
writeJson(path.join(dir,"transaction.json"),{...saved,pid:process.pid});
recoverUpdate(root);fs.rmSync(path.join(dir,"rollback.json"),{force:true});
const restored=readJson(path.join(dir,"installed.json"));
const status=readJson(path.join(dir,"status.json"),{});
writeJson(path.join(dir,"status.json"),{...status,installed:restored?.revision||null,updateAvailable:null,rolledBackAt:new Date().toISOString()});
NODE
  then fail "Откат не выполнен. Сервис оставлен остановленным."; return 1; fi
  systemctl start "$SERVICE"; sleep 2
  if active; then ok "Предыдущая версия восстановлена."; else fail "Откат выполнен, но сервис не запустился."; systemctl status "$SERVICE" --no-pager -l; return 1; fi
}
install_shortcut(){ install -m 755 "$SELF_PATH" /usr/local/bin/newsdigest-manager; ok "Команда установлена: newsdigest-manager"; }

draw_menu(){
  clear 2>/dev/null || true
  printf '%s\n' "$CYAN╔══════════════════════════════════════════════════════════╗$RESET"
  printf '%s\n' "$CYAN║                 NEWS DIGEST BOT MANAGER                 ║$RESET"
  printf '%s\n' "$CYAN╚══════════════════════════════════════════════════════════╝$RESET"
  printf "  Версия: %s   Сервис: %s\n" "$(version)" "$(systemctl is-active "$SERVICE" 2>/dev/null || echo unknown)"
  line
  echo "  ОБНОВЛЕНИЕ"; echo "   1. Проверить обновления GitHub"; echo "   2. Установить обновления"; echo "   3. Откатить последнее обновление"
  line
  echo "  УПРАВЛЕНИЕ СЕРВИСОМ"; echo "   4. Перезапустить бота"; echo "   5. Запустить бота"; echo "   6. Остановить бота"; echo "   7. Статус сервиса"
  line
  echo "  ОБСЛУЖИВАНИЕ"; echo "   8. Последние логи"; echo "   9. Логи в реальном времени"; echo "  10. Диагностика CPU / RAM / диска"; echo "  11. Резервная копия настроек и базы"; echo "  12. Установить команду newsdigest-manager"; echo "   0. Выход"
  line
}

if [[ "${1:-}" == "--install-command" ]]; then install_shortcut; exit $?; fi
while true; do
  draw_menu
  read -r -p "Выбери действие: " choice; echo
  case "$choice" in
    1) check_updates; pause_menu ;;
    2) install_update; pause_menu ;;
    3) rollback_update; pause_menu ;;
    4) restart_service; pause_menu ;;
    5) start_service; pause_menu ;;
    6) stop_service; pause_menu ;;
    7) show_status; pause_menu ;;
    8) show_logs; pause_menu ;;
    9) follow_logs; pause_menu ;;
    10) diagnostics; pause_menu ;;
    11) create_backup; pause_menu ;;
    12) install_shortcut; pause_menu ;;
    0) echo "Выход."; exit 0 ;;
    *) warn "Неизвестный пункт."; sleep 1 ;;
  esac
done
