#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Usage: local.sh APP OUTPUT serve|smoke|full|inspect [--timeline FILE | --demo ID] [--hide-chat] [--theme dark|light]' >&2
  echo 'Timeline options: --start SECONDS --seconds SECONDS' >&2
  echo 'Named demos use ASTRID_DEMO_FIXTURES and accept ASTRID_DEMO_DEFAULT.' >&2
  echo 'Set ASTRID_DEMO_STEPPED_CLOCK=1 to opt into stepped real-playback capture.' >&2
  exit 2
}

if [[ $# -lt 3 || ! $3 =~ ^(serve|smoke|full|inspect)$ ]]; then usage; fi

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
# Archive captures use the modern director and its stepped readiness contract.
if [[ -n $timeline_archive && -z ${ASTRID_DEMO_STEPPED_CLOCK:-} ]]; then export ASTRID_DEMO_STEPPED_CLOCK=1; fi
if [[ -z $timeline_archive && ( -n $archive_start || -n $archive_seconds ) ]]; then usage; fi

here=$(cd "$(dirname "$0")" && pwd)
app=$(cd "$app_arg" && pwd)
port=${ASTRID_DEMO_PORT:-2222}

node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$app" <<'JSCONTRACT'
import {pathToFileURL} from 'node:url';
const {assertAppContract}=await import(pathToFileURL(process.argv[2]));
assertAppContract(process.argv[3]);
JSCONTRACT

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

# Claim the output atomically before inspecting or writing it. Only the owner
# may clean artifacts, and an existing lock is always treated as user data.
output_owned=0
output_lock="$out/.astrid-capture-lock"
if [[ ${ASTRID_DEMO_STEPPED_CLOCK:-} == 1 && $mode != serve && $mode != inspect ]]; then
  if ! mkdir -- "$output_lock" 2>/dev/null; then
    echo 'Stepped capture requires a fresh, empty output directory (already claimed).' >&2
    exit 1
  fi
  if [[ -n $(find "$out" -mindepth 1 -maxdepth 1 ! -name '.astrid-capture-lock' -print -quit) ]]; then
    rmdir -- "$output_lock"
    echo 'Stepped capture requires a fresh, empty output directory.' >&2
    exit 1
  fi
  output_owned=1
fi

stage=
vite_pid=
cleanup() {
  local status=$?
  if [[ $status -ne 0 && $output_owned == 1 && $mode == full ]]; then
    # This request claimed an empty output directory. Remove only its own
    # pending or partially published success artifacts, retaining diagnostics.
    # Keep pending hardlinks as inode witnesses until rollback is complete.
    # A killed finalizer cannot execute its own Python exception handler.
    if [[ -f $out/full/compiled-project.json ]]; then
      python3 - "$out" <<'PYROLLBACK'
import json, os, sys
from pathlib import Path
out=Path(sys.argv[1]);full=out/'full'
try:
    project=json.loads((full/'compiled-project.json').read_text())
    if project.get('kind')=='modern':
        names=('intermediate.mkv','storyboard.png','timing-summary.json','anchors.json','ffprobe.json')
        pairs=[(full/('.astrid-pending-'+name),full/name) for name in names]
        pairs.extend([(full/'.astrid-pending.mp4',full/project.get('outputFile',f"{project['id']}.mp4")),(out/'smoke'/'smoke-receipt.pending.json',out/'smoke'/'smoke-receipt.json'),(full/'receipt.pending.json',full/'receipt.json')])
        for source,target in pairs:
            try:
                if os.path.samefile(source,target):target.unlink()
            except FileNotFoundError:pass
except (OSError,ValueError,KeyError):pass
PYROLLBACK
    fi
    rm -f -- "$out/smoke/smoke-receipt.pending.json" "$out/full/receipt.pending.json"
    rm -f -- "$out/full/.astrid-pending.mp4" "$out/full/.astrid-pending-intermediate.mkv" \
      "$out/full/.astrid-pending-storyboard.png" "$out/full/.astrid-pending-timing-summary.json" \
      "$out/full/.astrid-pending-anchors.json" "$out/full/.astrid-pending-ffprobe.json"
    if [[ -f $out/full/compiled-project.json ]]; then
      local movie_name
      movie_name=$(python3 - "$out/full/compiled-project.json" <<'PYCLEAN'
import json, re, sys
with open(sys.argv[1]) as file: project=json.load(file)
if project.get('kind')=='modern': sys.exit(0)
name=project.get('outputFile', f"{project['id']}.mp4")
if not re.fullmatch(r'[a-z0-9][a-z0-9-]*\.mp4', name): raise ValueError('invalid movie name')
print(name)
PYCLEAN
) || movie_name=
      if [[ -n $movie_name ]]; then rm -f -- "$out/full/$movie_name" "$out/smoke/smoke-receipt.json" "$out/full/receipt.json"; fi
    fi
  fi
  if [[ $status -eq 0 && $output_owned == 1 && $mode == full ]]; then
    rm -f -- "$out/smoke/smoke-receipt.pending.json" "$out/full/receipt.pending.json" \
      "$out/full/.astrid-pending.mp4" "$out/full/.astrid-pending-intermediate.mkv" \
      "$out/full/.astrid-pending-storyboard.png" "$out/full/.astrid-pending-timing-summary.json" \
      "$out/full/.astrid-pending-anchors.json" "$out/full/.astrid-pending-ffprobe.json"
  fi
  if [[ -n $vite_pid ]]; then
    kill "$vite_pid" 2>/dev/null || true
    wait "$vite_pid" 2>/dev/null || true
  fi
  if [[ -n $stage ]]; then rm -rf -- "$stage"; fi
  if [[ $output_owned == 1 ]]; then rmdir -- "$output_lock"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ ! -f "$app/node_modules/vite/bin/vite.js" ]]; then
  echo 'Install App dependencies with npm ci --legacy-peer-deps before launching.' >&2
  exit 1
fi

mkdir -p "$app/examples"
stage=$(mktemp -d "$app/examples/astrid-video-demo-XXXXXX")
mkdir "$stage/demos"
cp "$here/index.html" "$here/entry.tsx" "$here/demo-types.ts" "$here/workspace-loader.html" "$here/workspace-loader.ts" "$here/readiness-policy.mjs" "$here/readiness-policy.d.mts" "$stage/"
definition_dir="$stage/demos/$demo"
if [[ -n $timeline_archive ]]; then
  mkdir "$definition_dir"
else
  cp -R "$fixtures/$demo" "$definition_dir"
fi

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
node --experimental-strip-types "$here/prepare-workspace.mjs" "$app" "http://127.0.0.1:$port/examples/${stage##*/}/workspace-loader.html" "$definition_dir" "$demo" "$timeline_archive" "$archive_start" "$archive_seconds"
if [[ ${ASTRID_DEMO_STEPPED_CLOCK:-} == 1 && ( $mode == smoke || $mode == full ) ]]; then
  node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$definition_dir" "$demo" <<'JS'
import {pathToFileURL} from 'node:url';
const [plan, directory, demo] = process.argv.slice(2);
const {loadDemo} = await import(pathToFileURL(plan));
await loadDemo(directory, demo);
JS
  node --experimental-strip-types "$here/prepare-silent.mjs" "$app" "$definition_dir" "$demo"
fi
node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$definition_dir" "$demo" <<'JS'
import {pathToFileURL} from 'node:url';
const [plan, directory, demo] = process.argv.slice(2);
const {loadDemo} = await import(pathToFileURL(plan));
await loadDemo(directory, demo);
JS
if [[ $mode == inspect ]]; then
  node --experimental-strip-types "$here/inspect.mjs" "$definition_dir" "$demo" "$app"
  exit 0
fi
echo "Astrid demo is available at $ASTRID_DEMO_URL"

if [[ $mode == serve ]]; then
  wait "$vite_pid"
else
  if [[ ${ASTRID_DEMO_STEPPED_CLOCK:-} == 1 && $mode == full ]]; then export ASTRID_DEMO_PENDING_RECEIPTS=1; fi
  node --experimental-strip-types "$here/capture.mjs" "$app" "$definition_dir" "$out/smoke" smoke
  if [[ $mode == full ]]; then
    node --experimental-strip-types "$here/capture.mjs" "$app" "$definition_dir" "$out/full" full
    python3 "$here/encode.py" "$out/full"
    if [[ ${ASTRID_DEMO_PENDING_RECEIPTS:-} == 1 ]]; then
      python3 - "$out" <<'PYFINAL'
import json, os, sys
from pathlib import Path
out=Path(sys.argv[1]); full=out/'full'
p=json.loads((full/'compiled-project.json').read_text())
movie=full/p.get('outputFile',f"{p['id']}.mp4")
if p.get('kind')=='modern':
    pairs=[(full/('.astrid-pending-'+name),full/name) for name in ('intermediate.mkv','storyboard.png','timing-summary.json','anchors.json','ffprobe.json')]
    pairs.extend([(full/'.astrid-pending.mp4',movie),(out/'smoke'/'smoke-receipt.pending.json',out/'smoke'/'smoke-receipt.json'),(full/'receipt.pending.json',full/'receipt.json')])
    published=[]
    try:
        for source,target in pairs:
            stat=source.stat()
            os.link(source,target)  # Refuse a file another writer created after the output was claimed.
            published.append((target,stat.st_dev,stat.st_ino))
    except BaseException:
        for target,device,inode in published:
            try:
                stat=target.stat()
                if (stat.st_dev,stat.st_ino)==(device,inode):target.unlink()
            except FileNotFoundError:pass
        raise
else:
    os.replace(full/'.astrid-pending.mp4', movie)
    os.replace(out/'smoke'/'smoke-receipt.pending.json', out/'smoke'/'smoke-receipt.json')
    os.replace(full/'receipt.pending.json', full/'receipt.json')
PYFINAL
    fi
  fi
fi
