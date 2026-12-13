#!/usr/bin/env bash
set -euo pipefail

# Include missed builds and retries. Build all components without a baseline.
if [[ -z ${BASE_REV:-} ]] || ! git rev-parse --verify --quiet "$BASE_REV^{commit}" >/dev/null; then
    echo mixed
    exit 0
fi
paths=$(git diff --name-only --no-renames "$BASE_REV" HEAD --)
advisor=false
other=false
while IFS= read -r path; do
    case "$path" in
        advisor-ai/*|deploy/advisor-ai/*) advisor=true ;;
        Jenkinsfile) ;;
        *) other=true ;;
    esac
done <<< "$paths"
if [[ $advisor == false ]]; then
    echo other
elif [[ $other == true ]]; then
    echo mixed
else
    echo advisor
fi
