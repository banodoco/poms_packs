#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Usage: local.sh APP OUTPUT serve|smoke|full [--timeline FILE | --demo ID] [--hide-chat] [--theme dark|light]' >&2
  echo 'Timeline options: --start SECONDS --seconds SECONDS' >&2
  echo 'Named demos use ASTRID_DEMO_FIXTURES and accept ASTRID_DEMO_DEFAULT.' >&2
  exit 2
}

if [[ $# -lt 3 || ! $3 =~ ^(serve|smoke|full)$ ]]; then usage; fi

app_arg=$1
output_arg=$2
mode=$3
shift 3

chat=on
theme=dark
demo_override=
timeline_archive=
archive_start=
archive_seconds=
while [[ $# -gt 0 ]]; do
  case "$1" in
    --hide-chat) chat=off; shift ;;
    --demo)
      if [[ $# -lt 2 || ! $2 =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then usage; fi
      demo_override=$2
      shift 2
      ;;
    --timeline)
      if [[ $# -lt 2 || $2 == --* ]]; then usage; fi
      timeline_archive=$2
      shift 2
      ;;
    --start)
      if [[ $# -lt 2 || $2 == --* ]]; then usage; fi
      archive_start=$2
      shift 2
      ;;
    --seconds)
      if [[ $# -lt 2 || $2 == --* ]]; then usage; fi
      archive_seconds=$2
      shift 2
      ;;
    --theme)
      if [[ $# -lt 2 || ! $2 =~ ^(dark|light)$ ]]; then usage; fi
      theme=$2
      shift 2
      ;;
    *) usage ;;
  esac
done

if [[ -n $demo_override && -n $timeline_archive ]]; then usage; fi
if [[ -z $timeline_archive && ( -n $archive_start || -n $archive_seconds ) ]]; then usage; fi

here=$(cd "$(dirname "$0")" && pwd)
app=$(cd "$app_arg" && pwd)
port=${ASTRID_DEMO_PORT:-2222}

if [[ -n $timeline_archive ]]; then
  demo=timeline-archive
else
  demo=${demo_override:-${ASTRID_DEMO_DEFAULT:-}}
  if [[ ! $demo =~ ^[a-z0-9]+(-[a-z0-9]+)*$ || -z ${ASTRID_DEMO_FIXTURES:-} ]]; then usage; fi
  fixtures=$(cd "$ASTRID_DEMO_FIXTURES" && pwd)
  if [[ ! -f "$fixtures/$demo/definition.ts" ]]; then
    echo "Unknown demo: $demo" >&2
    exit 1
  fi
fi

mkdir -p "$output_arg"
out=$(cd "$output_arg" && pwd)

if [[ ! -f "$app/node_modules/vite/bin/vite.js" ]]; then
  echo 'Install App dependencies with npm ci --legacy-peer-deps before launching.' >&2
  exit 1
fi

mkdir -p "$app/examples"
stage=$(mktemp -d "$app/examples/astrid-video-demo-XXXXXX")
vite_pid=
cleanup() {
  if [[ -n $vite_pid ]]; then
    kill "$vite_pid" 2>/dev/null || true
    wait "$vite_pid" 2>/dev/null || true
  fi
  rm -rf -- "$stage"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir "$stage/demos"
cp "$here/index.html" "$here/entry.tsx" "$here/demo-types.ts" "$stage/"
definition_dir="$stage/demos/$demo"
if [[ -n $timeline_archive ]]; then
  archive_args=("$timeline_archive" "$definition_dir")
  if [[ -n $archive_start ]]; then archive_args+=(--start "$archive_start"); fi
  if [[ -n $archive_seconds ]]; then archive_args+=(--seconds "$archive_seconds"); fi
  python3 "$here/prepare-archive.py" "${archive_args[@]}"
else
  cp -R "$fixtures/$demo" "$definition_dir"
fi
node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$definition_dir" "$demo" <<'JS'
import {pathToFileURL} from 'node:url';
const [plan, directory, demo] = process.argv.slice(2);
const {loadDemo} = await import(pathToFileURL(plan));
await loadDemo(directory, demo);
JS

controls=off
if [[ $mode == serve ]]; then controls=on; fi
export ASTRID_DEMO_URL="http://127.0.0.1:$port/examples/${stage##*/}/index.html?demo=$demo&chat=$chat&controls=$controls&theme=$theme"
(
  cd "$app"
  PORT=$port exec node node_modules/vite/bin/vite.js --config config/vite/vite.config.ts \
    --host 127.0.0.1 --port "$port" --strictPort
) >"$out/vite.log" 2>&1 &
vite_pid=$!

for ((attempt=0; attempt<120; attempt++)); do
  if ! kill -0 "$vite_pid" 2>/dev/null; then
    cat "$out/vite.log" >&2
    exit 1
  fi
  if curl --fail --silent --max-time 2 "$ASTRID_DEMO_URL" >/dev/null; then
    break
  fi
  sleep 1
done
curl --fail --silent --show-error --max-time 2 "$ASTRID_DEMO_URL" >/dev/null
echo "Astrid demo is available at $ASTRID_DEMO_URL"

if [[ $mode == serve ]]; then
  wait "$vite_pid"
else
  node --experimental-strip-types "$here/capture.mjs" "$app" "$definition_dir" "$out/smoke" smoke
  if [[ $mode == full ]]; then
    node --experimental-strip-types "$here/capture.mjs" "$app" "$definition_dir" "$out/full" full
    python3 "$here/encode.py" "$out/full"
  fi
fi
