#!/usr/bin/env bash
# Wait for the launched Vite process and one successful response from its page.
set -euo pipefail
url=$1
server_pid=$2
attempts=${3:-120}
delay=${4:-1}
timeout=${5:-2}
for ((attempt=0; attempt<attempts; attempt++)); do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    echo 'Demo server exited before becoming ready.' >&2
    exit 1
  fi
  if curl --fail --silent --max-time "$timeout" "$url" >/dev/null; then
    exit 0
  fi
  if (( attempt+1<attempts )); then sleep "$delay"; fi
done
echo "Demo server did not become ready after $attempts attempts." >&2
exit 1
