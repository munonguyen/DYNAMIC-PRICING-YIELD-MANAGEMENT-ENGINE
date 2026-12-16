#!/usr/bin/env bash
set -euo pipefail

revision=$(git rev-parse HEAD)
[[ $revision =~ ^[0-9a-f]{40}$ ]]
remote="ubuntu@$EC2_HOST"
opts=(-i "$EC2_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=15)
upload=$(ssh "${opts[@]}" "$remote" 'mktemp -d /tmp/arena-news.XXXXXXXXXX')
[[ $upload =~ ^/tmp/arena-news[.][A-Za-z0-9]{10}$ ]]
trap 'ssh "${opts[@]}" "$remote" "rm -rf -- $upload"' EXIT
(
    cd target/classes
    tar czf - com/yieldengine/service/{EditorialArticleService,VenueTournamentService,VenueNewsDelivery}*.class \
        com/yieldengine/controller/publicapi/EditorialArticleController.class \
        com/yieldengine/repository/custom/EditorialArticleRepositoryCustom{,Impl}.class \
        db/migration/V69__venue_tournaments.sql db/migration/V71__venue_event_updates.sql messages{,_vi,_en}.properties
) | ssh "${opts[@]}" "$remote" "tar xzf - -C $upload"
scp -q "${opts[@]}" deploy/venue-news/{overlay.py,install.sh} "$remote:$upload/"
ssh "${opts[@]}" "$remote" "bash $upload/install.sh $upload $revision"
