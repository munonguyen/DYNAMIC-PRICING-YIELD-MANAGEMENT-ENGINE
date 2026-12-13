#!/usr/bin/env bash
# Run over SSH as the deployment user. Keep backend configuration separate.
set -euo pipefail
umask 027
upload=$1
revision=$2
digest=$3
[[ $revision =~ ^[a-f0-9]{40}$ && $digest =~ ^[a-f0-9]{64}$ ]]
root=/opt/arenapulse/advisor-ai
mkdir -p "$root/releases"
cd "$root"
exec 9>.publish.lock
flock -w 30 9
release="releases/$revision-$digest.jar"
work=$(mktemp -d .verify.XXXXXXXXXX)
pid=
stop_probe() {
    if [[ -n $pid ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" || true
        pid=
    fi
}
cleanup() {
    stop_probe
    rm -rf -- "$work"
}
trap cleanup EXIT
install -m 0644 "$upload" "$work/advisor.jar"
printf '%s  %s\n' "$digest" "$work/advisor.jar" | sha256sum --check -

# Test the actual artifact on a temporary loopback port without provider keys.
env -i PATH=/usr/bin:/bin HOME="$PWD/$work" timeout -k 5s 60s /usr/bin/java \
    -Xms24m -Xmx112m -XX:+UseSerialGC -XX:ActiveProcessorCount=1 \
    -jar "$work/advisor.jar" --server.address=127.0.0.1 --server.port=0 \
    --advisor.enabled=false --spring.config.location=classpath:/application.yml \
    >"$work/startup.log" 2>&1 &
pid=$!
for attempt in {1..45}; do
    kill -0 "$pid" || { echo 'Advisor exited during startup' >&2; exit 1; }
    port=$(sed -nE 's/.*Tomcat started on port ([0-9]+).*/\1/p' "$work/startup.log" | head -1)
    if [[ -n $port ]]; then break; fi
    sleep 1
done
[[ -n $port ]] || { echo 'Advisor startup timed out' >&2; exit 1; }
status=$(curl -sS --max-time 5 -o "$work/result" -w '%{http_code}' -X POST "http://127.0.0.1:$port/internal/advise")
[[ $status == 503 ]] && grep -q '"code":"ADVISOR_UNAVAILABLE"' "$work/result" || {
    echo "Unexpected disabled advisor response HTTP $status" >&2
    exit 1
}
stop_probe
echo 'Advisor startup and disabled-mode check passed. Probe stopped.'

# Only switch the link after a successful probe. Keep prior releases intact.
mv "$work/advisor.jar" "$release"
ln -s "$release" "$work/current.jar"
mv -Tf "$work/current.jar" current.jar
echo "Published advisor $revision at $root/current.jar without activation"
