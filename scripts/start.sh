#!/bin/sh
# Starts a Claim Claws gateway from ~/.claimclaws/<name> with a clean environment.
# Only REQUESTY_API_KEY is passed through, and only if you set it.
set -e
cd "$(dirname "$0")/.."
d="${CLAIMCLAWS_HOME:-$HOME/.claimclaws}/${1:-dibs}"
exec env -i HOME="$HOME" PATH="$PATH" TZ="${TZ:-Asia/Kolkata}" \
  ${REQUESTY_API_KEY:+REQUESTY_API_KEY="$REQUESTY_API_KEY"} ${GEMINI_API_KEY:+GEMINI_API_KEY="$GEMINI_API_KEY"} \
  ${NODE_USE_ENV_PROXY:+NODE_USE_ENV_PROXY="$NODE_USE_ENV_PROXY"} \
  ${HTTPS_PROXY:+HTTPS_PROXY="$HTTPS_PROXY"} ${NODE_EXTRA_CA_CERTS:+NODE_EXTRA_CA_CERTS="$NODE_EXTRA_CA_CERTS"} \
  ${NO_PROXY:+NO_PROXY="$NO_PROXY"} \
  OPENCLAW_STATE_DIR="$d" OPENCLAW_CONFIG_PATH="$d/openclaw.json" OPENCLAW_DISABLE_BONJOUR=1 \
  openclaw gateway run
