#!/usr/bin/env bash
# JBlock Games installer. Run from this folder: sudo bash deploy.sh
# Installs to /opt/jblock-games, runs it as the jblock-games service on the loopback port the old
# Snitch service used, serves it at /games/ and redirects /snitch/ there. Safe to re-run for updates.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo."; exit 1; }
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${DEST:-/opt/jblock-games}"; PORT="${PORT:-3050}"; DOMAIN="${DOMAIN:-jblock.gg}"; RUN_AS="${RUN_AS:-www-data}"
NODE="$(command -v node || true)"; [ -n "$NODE" ] || { echo "Node.js not found for root."; exit 1; }

echo "==> Installing to ${DEST}"
mkdir -p "$DEST/data"
for d in lib games public snitch; do rm -rf "$DEST/$d"; cp -r "$SRC/$d" "$DEST/$d"; done
cp "$SRC"/server.js "$SRC"/package.json "$SRC"/package-lock.json "$SRC"/README.md "$DEST"/
(cd "$DEST" && npm install --omit=dev --no-audit --no-fund)
chown -R "$RUN_AS":"$RUN_AS" "$DEST"; chmod 700 "$DEST/data"

echo "==> Switching services"
if systemctl list-unit-files snitch.service >/dev/null 2>&1 && systemctl is-enabled --quiet snitch 2>/dev/null; then systemctl disable --now snitch; echo "    old snitch service stopped and disabled (files left in /opt/snitch)"; fi
systemctl stop snitch 2>/dev/null || true
cat > /etc/systemd/system/jblock-games.service <<UNIT
[Unit]
Description=JBlock Games
After=network.target
[Service]
User=${RUN_AS}
WorkingDirectory=${DEST}
Environment=PORT=${PORT}
Environment=HOST=127.0.0.1
Environment=PUBLIC_ORIGIN=https://${DOMAIN}
ExecStart=${NODE} server.js
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable jblock-games >/dev/null 2>&1
systemctl restart jblock-games
sleep 1.5
curl -fsS "http://127.0.0.1:${PORT}/healthz" >/dev/null || { echo "Service did not come up. Check: journalctl -u jblock-games -n 50"; exit 1; }
echo "    jblock-games is up on 127.0.0.1:${PORT}"

echo "==> nginx: /games/ and the /snitch/ redirect"
BK="/root/jblock-games-nginx-backup-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$BK" /etc/nginx/snippets
[ -f /etc/nginx/snippets/snitch.conf ] && cp /etc/nginx/snippets/snitch.conf "$BK/snitch.conf"
[ -f /etc/nginx/snippets/jblock-games.conf ] && cp /etc/nginx/snippets/jblock-games.conf "$BK/jblock-games.conf"
cat > /etc/nginx/snippets/jblock-games.conf <<NGX
location = /games { return 301 /games/; }
location /games/ {
    proxy_pass http://127.0.0.1:${PORT}/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_read_timeout 3600s;
}
NGX
cat > /etc/nginx/snippets/snitch.conf <<NGX
location = /snitch { return 302 /games/snitch/; }
location /snitch/ { return 302 /games/snitch/; }
NGX
if ! DOMAIN="$DOMAIN" SNIPPET="jblock-games.conf" NGINX_DIR="${NGINX_DIR:-/etc/nginx}" python3 "$SRC/nginx_patch.py"; then
  [ -f "$BK/snitch.conf" ] && cp "$BK/snitch.conf" /etc/nginx/snippets/snitch.conf
  echo "nginx change failed and was rolled back."; exit 1
fi
echo "==> Done. Open https://${DOMAIN}/games/"
