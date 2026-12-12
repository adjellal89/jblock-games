#!/usr/bin/env bash
# One-time (re-runnable) casino setup. Run with sudo from this folder, before or after deploy.sh.
#  - backs up the jbcoin database
#  - creates the jbcasino database and tables
#  - creates a database user that can ONLY change coin balances, add ledger rows and use the casino tables
#  - funds the house vault once, and writes /opt/jblock-games/data/casino.json
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo."; exit 1; }
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${DEST:-/opt/jblock-games}"; RUN_AS="${RUN_AS:-www-data}"
COIN_DB="${COIN_DB:-jbcoin}"; CAS_DB="${CAS_DB:-jbcasino}"; DB_USER="${DB_USER:-jbcasino}"
VAULT_START="${VAULT_START:-300}"; ADMINS="${ADMINS:?set ADMINS to a comma-separated list of SteamID64s}"
CFG="$DEST/data/casino.json"; mkdir -p "$DEST/data"

BK="/root/jbcoin-backup-before-casino-$(date +%Y%m%d-%H%M%S).sql.gz"
mysqldump --single-transaction "$COIN_DB" | gzip > "$BK"; chmod 600 "$BK"
echo "==> Backed up $COIN_DB to $BK ($(du -h "$BK" | cut -f1))"

echo "==> Creating $CAS_DB and its tables"
node -e '
const { SCHEMA } = require(process.argv[1] + "/lib/casino/bank.js");
console.log(SCHEMA(process.argv[2]).join(";\n") + ";");' "$SRC" "$CAS_DB" | mysql

if [ -f "$CFG" ]; then PASS="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).db.password)' "$CFG")"; echo "==> Keeping the existing database password"
else PASS="$(openssl rand -hex 24)"; fi

echo "==> Database user $DB_USER with the narrowest rights that work"
mysql <<SQL
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${PASS}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${DB_USER}'@'localhost';
GRANT SELECT (steam_id, name, coins), UPDATE (coins) ON \`${COIN_DB}\`.balances TO '${DB_USER}'@'localhost';
GRANT INSERT ON \`${COIN_DB}\`.transactions TO '${DB_USER}'@'localhost';
GRANT SELECT (steam_id) ON \`${COIN_DB}\`.jbc_blacklist TO '${DB_USER}'@'localhost';
GRANT SELECT, INSERT, UPDATE ON \`${CAS_DB}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
INSERT IGNORE INTO \`${CAS_DB}\`.settings (k, v) VALUES ('enabled','1'), ('max_bet','5'), ('max_profit','100');
SQL
if [ "$(mysql -N -e "SELECT COUNT(*) FROM \`${CAS_DB}\`.vault")" = "0" ]; then
  mysql -e "INSERT INTO \`${CAS_DB}\`.vault (id, balance) VALUES (1, ${VAULT_START}); INSERT INTO \`${CAS_DB}\`.vault_log (delta, by_name, reason, balance_after) VALUES (${VAULT_START}, 'setup', 'initial house funding', ${VAULT_START});"
  echo "==> Vault funded with ${VAULT_START} JBC"
else echo "==> Vault already exists: $(mysql -N -e "SELECT balance FROM \`${CAS_DB}\`.vault WHERE id=1") JBC (left as is)"; fi

umask 077
cat > "$CFG" <<JSON
{ "db": { "socketPath": "/run/mysqld/mysqld.sock", "user": "${DB_USER}", "password": "${PASS}" }, "coinDb": "${COIN_DB}", "casinoDb": "${CAS_DB}", "admins": ["${ADMINS//,/\",\"}"] }
JSON
chown "$RUN_AS":"$RUN_AS" "$CFG"; chmod 600 "$CFG"
echo "==> Wrote $CFG. Restart the service to switch the casino on: systemctl restart jblock-games"
