#!/usr/bin/env bash
set -euo pipefail

jars=(advisor-ai/target/arena-advisor-ai-*.jar)
[[ ${#jars[@]} == 1 && -f ${jars[0]} ]]
revision=$(git rev-parse HEAD)
digest=$(sha256sum "${jars[0]}" | cut -d' ' -f1)
echo "Advisor revision $revision SHA-256 $digest"

remote="$ADVISOR_EC2_USER@$EC2_HOST"
opts=(-i "$EC2_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new)
upload=$(ssh "${opts[@]}" "$remote" 'mktemp /tmp/arena-advisor.XXXXXXXXXX')
[[ $upload =~ ^/tmp/arena-advisor[.][A-Za-z0-9]{10}$ ]]
trap 'ssh "${opts[@]}" "$remote" "rm -f -- $upload"' EXIT
scp -q "${opts[@]}" "${jars[0]}" "$remote:$upload"
ssh "${opts[@]}" "$remote" "bash -s -- $upload $revision $digest" < deploy/advisor-ai/install.sh
