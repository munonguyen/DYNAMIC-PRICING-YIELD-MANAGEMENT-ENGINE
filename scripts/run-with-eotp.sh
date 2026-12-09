#!/bin/sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
fragment="${EOTP_ENV_FILE:-.env.eotp.local}"
if [ ! -f "$fragment" ]; then
    echo "Missing server-only eOTP configuration fragment" >&2
    exit 1
fi
set -a
. "./$fragment"
set +a
if [ -z "${EASYOTP_API_KEY:-}" ] || [ -z "${EASYOTP_API_SECRET:-}" ]; then
    echo "Missing eOTP project credentials" >&2
    exit 1
fi
# Environment takes precedence over historical provider settings imported from .env.
export SMS_PROVIDER=EOTP EOTP_ENABLED=true FIREBASE_PHONE_ENABLED=false SPEEDSMS_ENABLED=false
if [ "$#" -eq 0 ]; then
    exec mvn spring-boot:run
fi
exec "$@"
