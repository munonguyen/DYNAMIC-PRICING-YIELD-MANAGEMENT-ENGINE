#!/usr/bin/env bash
set -euo pipefail
umask 077
upload=$1
revision=$2
[[ $upload =~ ^/tmp/arena-news[.][A-Za-z0-9]{10}$ && $revision =~ ^[0-9a-f]{40}$ ]]
app=/opt/arenapulse
service=arenapulse-backend
live=$app/app.jar
api=http://127.0.0.1:8085/api/v1
release=$app/releases/news-$revision
exec 9>"$app/releases/venue-news.lock"
flock -n 9

schema() {
    sudo -n docker exec yield_engine_postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select max(version::integer),count(*) filter(where not success),count(*) filter(where version::integer between 56 and 66) from flyway_schema_history"'
}
health() {
    systemctl is-active --quiet "$service" || return 1
    curl -fs --max-time 5 "$api/news" | python3 -c 'import sys,json; sys.exit(0 if isinstance(json.load(sys.stdin),list) else 1)' 2>/dev/null || return 1
    curl -fs --max-time 5 "$api/advisor/config" | python3 -c 'import sys,json; sys.exit(0 if json.load(sys.stdin).get("enabled") is False else 1)' 2>/dev/null || return 1
    for endpoint in news/publishing-context community/chat/conversations; do
        [[ $(curl -s --max-time 5 -o /dev/null -w '%{http_code}' "$api/$endpoint") == 401 ]] || return 1
    done
}
wait_for_backend() {
    for attempt in {1..60}; do
        if health; then return 0; fi
        sleep 2
    done
    return 1
}
replace_jar() {
    sudo -n install -m 0644 "$1" "$app/.news-$revision.tmp"
    sudo -n mv -fT "$app/.news-$revision.tmp" "$live"
    sudo -n systemctl restart "$service"
}
health
[[ $(schema) == '68|0|0' ]]
if [[ -f $release/installed.sha256 ]] && sha256sum -c "$release/installed.sha256"; then
    echo 'Venue news is already active and healthy.'
    exit 0
fi
python3 "$upload/overlay.py" "$live" "$upload" "$upload/candidate.jar"
mkdir -p "$release"
backup=$(mktemp -d "$release/backup.XXXXXXXX")
cp "$live" "$backup/app.jar"
sudo -n docker exec yield_engine_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup/database.dump"
sudo -n docker exec -i yield_engine_postgres pg_restore -l < "$backup/database.dump" >/dev/null
(cd "$backup" && sha256sum app.jar database.dump > backup.sha256)
echo "Venue news backup verified at $backup"
expected=$(sha256sum "$upload/candidate.jar" | cut -d' ' -f1)
rollback() {
    trap - EXIT INT TERM HUP
    if [[ $(sha256sum "$live" | cut -d' ' -f1) == "$expected" ]]; then
        echo 'Venue news verification failed. Restoring previous application.' >&2
        replace_jar "$backup/app.jar"
        wait_for_backend && echo 'Previous application is healthy.'
    fi
    exit 1
}
# Recheck the base after taking the backup and before switching the live file.
echo "b7906a680cd13c018ed1d97c1eced8fefcf6538dca50065c0b7369aef54eaa91  $backup/app.jar" | sha256sum -c -
cmp "$backup/app.jar" "$live"
old_pid=$(systemctl show -p MainPID --value "$service")
trap rollback EXIT
trap 'exit 1' INT TERM HUP
replace_jar "$upload/candidate.jar"
wait_for_backend
[[ $(systemctl show -p MainPID --value "$service") != "$old_pid" ]]
[[ $(schema) == '68|0|0' ]]
echo "$expected  $live" | sha256sum -c -
printf '%s  %s\n' "$expected" "$live" > "$release/installed.sha256"
trap - EXIT INT TERM HUP
echo "Venue news deployed $revision SHA-256 $expected, V68 unchanged, health checks passed."
