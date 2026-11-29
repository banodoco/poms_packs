#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo 'Usage: test-capture.sh APP [OUTPUT_ROOT]' >&2
  exit 2
fi
here=$(cd "$(dirname "$0")" && pwd)
pack=$(cd "$here/../../.." && pwd)
app=$(cd "$1" && pwd)
run_root=${2:-"$pack/../run/apd6-capture"}
mkdir -p "$run_root"
run=$(mktemp -d "$run_root/run.XXXXXX")
export ASTRID_DEMO_BROWSER=${ASTRID_DEMO_BROWSER:-chromium}
if [[ -z ${ASTRID_DEMO_PORT:-} ]]; then
  ASTRID_DEMO_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
fi
export ASTRID_DEMO_PORT
export ASTRID_DEMO_FIXTURES="$here/examples"
export ASTRID_APP_CHECKOUT="$app"

node --experimental-strip-types --test "$here/clock.test.mjs" >"$run/clock.log" 2>&1 || {
  cat "$run/clock.log" >&2
  exit 1
}
python3 - "$pack/astrid_video/docs/references/example-app-demo.yaml" <<'PY' >"$run/example-yaml.log" 2>&1
import sys, yaml
with open(sys.argv[1], encoding='utf8') as stream:
    value=yaml.safe_load(stream)
assert value['id']=='passing-shapes'
assert value['workspace']=={'example':'light-study-v1'}
assert len(value['poses'])==2
PY

mismatch_app=${ASTRID_DEMO_CONTRACT_MISMATCH_APP:-"$pack/../astrid-app"}
if [[ ! -f "$mismatch_app/src/app/demo/index.tsx" ]]; then
  echo 'Set ASTRID_DEMO_CONTRACT_MISMATCH_APP to an older App checkout.' >&2
  exit 2
fi
node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$mismatch_app" <<'JS' >"$run/contract-mismatch.log" 2>&1
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const [{assertAppContract,checkoutCommit}, app] = await import(pathToFileURL(process.argv[2])).then(async m=>[m,process.argv[3]]);
const commit=checkoutCommit(app);
assert.throws(()=>assertAppContract(app),error=>error.message===`Unsupported App demo contract at ${commit}; requires App e895952e7e2b1b90701d8d50096c4bbc2ea474b8`);
JS

ASTRID_DEMO_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
export ASTRID_DEMO_PORT
if ! "$here/local.sh" "$app" "$run/passing-shapes" smoke --demo passing-shapes >"$run/passing-shapes.log" 2>&1; then
  cat "$run/passing-shapes.log" >&2
  exit 1
fi
export ASTRID_DEMO_FIXTURES="$here/examples/invalid"
export ASTRID_DEMO_STEPPED_CLOCK=1
for case in unknown-cue foreign-asset conflicting-patch failure-as-success missing-anchor runtime-request; do
  if [[ $case == runtime-request ]]; then unset ASTRID_DEMO_STEPPED_CLOCK; else export ASTRID_DEMO_STEPPED_CLOCK=1; fi
  out="$run/invalid-$case"
  mkdir -p "$out"
  ASTRID_DEMO_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
  export ASTRID_DEMO_PORT
  mode=inspect
  if [[ $case == runtime-request ]]; then mode=full; fi
  if "$here/local.sh" "$app" "$out" "$mode" --demo "$case" >"$run/invalid-$case.log" 2>&1; then
    echo "Invalid fixture unexpectedly captured: $case" >&2
    exit 1
  fi
  case "$case" in
    unknown-cue|failure-as-success) pattern="Invalid App demo" ;;
    foreign-asset) pattern="unknown asset" ;;
    conflicting-patch) pattern="overlapping revisions" ;;
    missing-anchor) pattern="Unknown accent or anchor" ;;
    runtime-request) pattern="Unexpected Runtime requests" ;;
  esac
  if ! grep -Fq "$pattern" "$run/invalid-$case.log"; then
    echo "Invalid fixture failed for an unexpected reason: $case (expected: $pattern)" >&2
    cat "$run/invalid-$case.log" >&2
    exit 1
  fi
  if find "$out" -type f -name '*.mp4' -print -quit | grep -q .; then
    echo "Invalid fixture left an MP4: $case" >&2
    exit 1
  fi
done
printf 'APD-6 capture proof passed. Evidence: %s\n' "$run"
