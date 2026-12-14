#!/usr/bin/env bash
# Interactive installation and reconfiguration of NewsDigestBot on Ubuntu and Debian/systemd.
set -euo pipefail

APP_USER="newsbot"
APP_DIR="/opt/news-digest-bot"
SERVICE="news-digest-bot"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ "$(id -u)" -ne 0 ]; then
  echo "Запустите sudo bash deploy/install.sh" >&2
  exit 1
fi
# Use system binaries: root's nvm installation is not available to the newsbot user.
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin"
. "$SRC_DIR/deploy/dependencies.sh"
mkdir -p /run/lock
exec 9>/run/lock/newsdigest-install.lock
if ! flock -n 9; then echo "Другой установщик NewsDigestBot уже работает." >&2; exit 1; fi
BACKUP=""
WAS_ACTIVE=0
WAS_ENABLED=0
ROLLBACK_READY=0
systemctl is-active --quiet "$SERVICE" 2>/dev/null && WAS_ACTIVE=1
systemctl is-enabled --quiet "$SERVICE" 2>/dev/null && WAS_ENABLED=1
rollback_install() {
  local rc=$?
  trap - EXIT INT TERM
  if [ "$rc" -eq 0 ]; then return; fi
  set +e
  echo "Установка завершилась ошибкой ($rc)." >&2
  if [ "$ROLLBACK_READY" -eq 1 ]; then
    if [ "$(systemctl show -p LoadState --value "$SERVICE" 2>/dev/null || true)" = loaded ]; then
      systemctl stop "$SERVICE" || true
    fi
    local failed
    failed="$(mktemp -d /opt/newsdigest-failed.XXXXXXXX)" || exit "$rc"
    if [ -e "$APP_DIR" ]; then
      mv "$APP_DIR" "$failed/app" || exit "$rc"
    fi
    if [ -f "$BACKUP/app.tar" ]; then
      mkdir -p "$APP_DIR"
      if ! tar -xpf "$BACKUP/app.tar" -C "$APP_DIR"; then
        echo "Не удалось восстановить приложение. Архив: $BACKUP; неудачная версия: $failed" >&2
        exit "$rc"
      fi
    fi
    for target in "/etc/systemd/system/$SERVICE.service" "/etc/nginx/sites-available/$SERVICE" "/etc/nginx/sites-enabled/$SERVICE" "/etc/nginx/sites-enabled/default"; do
      if [ -e "$BACKUP/system$target" ] || [ -L "$BACKUP/system$target" ]; then
        rm -f "$target"
        mkdir -p "$(dirname "$target")"
        cp -a "$BACKUP/system$target" "$target" || exit "$rc"
      else
        rm -f "$target"
      fi
    done
    systemctl daemon-reload
    if [ "$WAS_ENABLED" -eq 1 ]; then
      systemctl enable "$SERVICE"
    elif [ -f "/etc/systemd/system/$SERVICE.service" ]; then
      systemctl disable "$SERVICE"
    else
      rm -f "/etc/systemd/system/multi-user.target.wants/$SERVICE.service"
    fi
    if command -v nginx >/dev/null && systemctl is-active --quiet nginx && nginx -t; then systemctl reload nginx; fi
    if [ "$WAS_ACTIVE" -eq 1 ]; then
      systemctl start "$SERVICE" || echo "Не удалось запустить прежний сервис" >&2
    fi
    echo "Резервная копия: $BACKUP; неудачная версия: $failed" >&2
  elif [ "$WAS_ACTIVE" -eq 1 ]; then
    systemctl start "$SERVICE"
  fi
  exit "$rc"
}
trap rollback_install EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [ "$WAS_ACTIVE" -eq 1 ]; then
  echo "Останавливаю предыдущий экземпляр на время обновления файлов…"
  systemctl stop "$SERVICE"
fi
umask 077
install -d -m 700 /var/backups/newsdigestbot
BACKUP="$(mktemp -d /var/backups/newsdigestbot/install-$(date +%Y%m%d-%H%M%S)-XXXXXXXX)"
if [ -d "$APP_DIR" ]; then
  tar -cpf "$BACKUP/app.tar" -C "$APP_DIR" .
  tar -tf "$BACKUP/app.tar" >/dev/null
fi
for target in "/etc/systemd/system/$SERVICE.service" "/etc/nginx/sites-available/$SERVICE" "/etc/nginx/sites-enabled/$SERVICE" "/etc/nginx/sites-enabled/default"; do
  if [ -e "$target" ] || [ -L "$target" ]; then
    mkdir -p "$BACKUP/system$(dirname "$target")"
    cp -a "$target" "$BACKUP/system$target"
  fi
done
ROLLBACK_READY=1
echo "Резервная копия: $BACKUP"
install_dependencies
NODE_BIN="/usr/bin/node"
umask 022
if [ -f "$APP_DIR/src/services/auto_updater.js" ]; then
  "$NODE_BIN" -e "require(process.argv[1]).recoverUpdate(process.argv[2])" "$APP_DIR/src/services/auto_updater.js" "$APP_DIR"
fi
echo "[4/8] Подготавливаю файлы приложения…"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --shell /usr/sbin/nologin --home-dir "$APP_DIR" "$APP_USER"
fi
mkdir -p "$APP_DIR"
if [ "$SRC_DIR" != "$APP_DIR" ]; then
  (cd "$SRC_DIR" && tar cf - --exclude=node_modules --exclude=.git --exclude=.updates --exclude=.npm --exclude=logs --exclude='*.db*' --exclude=.env --exclude='.env.*.bak' --exclude=config.json --exclude='config.json.*.bak' .) | (cd "$APP_DIR" && tar xf -)
fi
if [ ! -f "$APP_DIR/.env" ] && [ "$SRC_DIR" != "$APP_DIR" ]; then
  if [ -f "$SRC_DIR/.env" ]; then
    install -m 600 "$SRC_DIR/.env" "$APP_DIR/.env"
  elif [ -f "$SRC_DIR/config.json" ] && [ ! -f "$APP_DIR/config.json" ]; then
    install -m 600 "$SRC_DIR/config.json" "$APP_DIR/config.json"
  fi
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
echo "[5/8] Устанавливаю зависимости приложения…"
if [ -f "$APP_DIR/package-lock.json" ]; then
  (cd "$APP_DIR" && runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm ci --omit=dev --no-audit --no-fund)
else
  (cd "$APP_DIR" && runuser -u "$APP_USER" -- env HOME="$APP_DIR" npm install --omit=dev --no-audit --no-fund)
fi
echo "Проверяю работоспособность SQLite…"
(cd "$APP_DIR" && runuser -u "$APP_USER" -- "$NODE_BIN" -e 'const db = new (require("better-sqlite3"))(":memory:"); db.prepare("SELECT 1").get(); db.close(); console.log("SQLite работает");')
echo "[6/8] Настройка конфигурации…"
# No keys or passwords are passed through argv/environment or printed by the wizard.
echo "В браузере доступны проверка Telegram и ИИ, HTML-редактор и автосохранение."
"$NODE_BIN" "$APP_DIR/scripts/configure.js" "$APP_DIR/.env" --web-only
"$NODE_BIN" "$APP_DIR/scripts/select_port.js" "$APP_DIR/.env"
mkdir -p "$APP_DIR/logs"
mkdir -p "$APP_DIR/data/proxies"
PROXY_FILE="$APP_DIR/data/proxies/socks5.txt"
if [ ! -s "$PROXY_FILE" ]; then
  echo "Один раз загружаю резервный список SOCKS5 для публичных RSS…"
  PROXY_TEMP="$PROXY_FILE.tmp"
  if curl --fail --location --silent --show-error --max-time 30 \
    "https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/socks5/data.txt" \
    --output "$PROXY_TEMP" && grep -q '^socks5://' "$PROXY_TEMP"; then
    chmod 600 "$PROXY_TEMP"
    mv "$PROXY_TEMP" "$PROXY_FILE"
  else
    rm -f "$PROXY_TEMP"
    echo "Список прокси недоступен. Установка продолжится без резервного маршрута RSS." >&2
  fi
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$APP_DIR/.env"
(cd "$APP_DIR" && runuser -u "$APP_USER" -- "$NODE_BIN" src/main.js --validate-install)

WEB_ENABLED="$("$NODE_BIN" -p "require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.enabled === true")"
WEB_DOMAIN="$("$NODE_BIN" -p "require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.domain || ''")"
WEB_PORT="$("$NODE_BIN" -p "Number(require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.port || 3000)")"
WEB_SSL="$("$NODE_BIN" -p "require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.auto_ssl === true")"
WEB_EMAIL="$("$NODE_BIN" -p "require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.ssl_email || ''")"
echo "[7/8] Проверяю настройки веб-панели и SSL…"
DUCKDNS_ENABLED="$("$NODE_BIN" -p "require('$APP_DIR/src/services/env_config').readConfig('$APP_DIR/.env').web?.duckdns?.enabled === true")"
if [ "$DUCKDNS_ENABLED" = true ]; then
  echo "Обновляю DuckDNS и ожидаю привязку домена к IPv4 сервера…"
  "$NODE_BIN" "$APP_DIR/src/services/duckdns.js" "$APP_DIR/.env"
fi
SSL_DONE=0
if [ "$WEB_ENABLED" = true ] && [ "$WEB_SSL" = true ]; then
  if ! [[ "$WEB_DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ ]] || ! [[ "$WEB_PORT" =~ ^[0-9]+$ ]] || [ "$WEB_PORT" -lt 1 ] || [ "$WEB_PORT" -gt 65535 ]; then
    echo "Некорректный домен или порт веб-панели" >&2
    exit 1
  fi
  # The wizard already records the user’s choice of automatic HTTPS.
  if [ -n "$WEB_DOMAIN" ]; then
    MISSING_WEB_PACKAGES=()
    for package in nginx certbot python3-certbot-nginx; do
      if [ "$(dpkg-query -W -f='${Status}' "$package" 2>/dev/null || true)" != "install ok installed" ]; then
        MISSING_WEB_PACKAGES+=("$package")
      fi
    done
    if [ "${#MISSING_WEB_PACKAGES[@]}" -gt 0 ]; then
      DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get update
      DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y --no-upgrade "${MISSING_WEB_PACKAGES[@]}"
    fi
    mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled
    cat > "/etc/nginx/sites-available/$SERVICE" <<NGINX
server {
  listen 80;
  server_name $WEB_DOMAIN;
  location / {
    proxy_pass http://127.0.0.1:$WEB_PORT;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
NGINX
    ln -sf "/etc/nginx/sites-available/$SERVICE" "/etc/nginx/sites-enabled/$SERVICE"
    nginx -t
    systemctl enable --now nginx
    systemctl reload nginx
    CERTBOT_ARGS=(--nginx -d "$WEB_DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring)
    if [ -n "$WEB_EMAIL" ]; then CERTBOT_ARGS+=(--email "$WEB_EMAIL"); else CERTBOT_ARGS+=(--register-unsafely-without-email); fi
    if certbot "${CERTBOT_ARGS[@]}"; then
      SSL_DONE=1
      systemctl enable --now certbot.timer
    else
      echo "Не удалось выпустить SSL. Проверь DNS домена $WEB_DOMAIN и доступность портов 80/443, затем повтори установку." >&2
      exit 1
    fi
  fi
fi
# Record the exact deployed revision before the first service launch.
# Never identify a dirty source checkout as an unmodified GitHub revision.
if git -C "$SRC_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  REVISION="$(git -C "$SRC_DIR" rev-parse HEAD)"
  if [ -n "$(git -C "$SRC_DIR" status --porcelain --untracked-files=no)" ]; then
    echo "Исходный репозиторий содержит локальные изменения. Используй чистую рабочую копию." >&2
    exit 1
  fi
  MANIFEST="$(mktemp)"
  git -C "$SRC_DIR" ls-files -z > "$MANIFEST"
  "$NODE_BIN" "$APP_DIR/scripts/record_install.js" "$APP_DIR" "$REVISION" "$MANIFEST"
  rm -f "$MANIFEST"
else
  echo "Не удалось определить установленный коммит GitHub. Установка требует git clone." >&2
  exit 1
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR/.updates"
echo "[8/8] Настраиваю и запускаю systemd-сервис…"
cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=NewsDigestBot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
ExecStart=$NODE_BIN $APP_DIR/src/main.js
Restart=always
RestartSec=5
TimeoutStopSec=30
User=$APP_USER
Environment=HOME=$APP_DIR

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable "$SERVICE"
systemctl restart "$SERVICE"
for attempt in $(seq 1 10); do
  sleep 2
  if ! systemctl is-active --quiet "$SERVICE" || [ "$(systemctl show -p NRestarts --value "$SERVICE")" != 0 ]; then
    echo "Сервис не запустился или перезапускается. Последние сообщения:" >&2
    systemctl status "$SERVICE" --no-pager -l >&2 || true
    journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
    exit 1
  fi
done
ROLLBACK_READY=0
echo "Готово. Сервис запущен: $SERVICE"
echo "Конфигурация: $APP_DIR/.env"
echo "После открытия панели войди по заданному паролю, заполни настройки и нажми Сохранить и включить бота."
echo "Восстановление доступа к панели через терминал: sudo -u $APP_USER $NODE_BIN $APP_DIR/scripts/configure.js"
echo "После изменения настроек: sudo systemctl restart $SERVICE"
echo "Логи: sudo journalctl -u $SERVICE -f"
if [ "$SSL_DONE" = 1 ]; then
  echo "Панель: https://$WEB_DOMAIN (SSL продлевается автоматически)"
elif [ "$WEB_ENABLED" = true ]; then
  echo "Веб-панель включена на порту $WEB_PORT; автоматический SSL отключён."
else
  echo "Веб-панель отключена. Nginx и SSL для неё не устанавливались."
fi
