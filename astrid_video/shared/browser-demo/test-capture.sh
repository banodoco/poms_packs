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
app_git=''
mismatch_app=''
fault_app=''
cleanup_worktrees() {
  [[ -n $app_git && -n $mismatch_app && -d $mismatch_app ]] && git -C "$app_git" worktree remove --force "$mismatch_app" >/dev/null 2>&1 || true
  [[ -n $app_git && -n $fault_app && -d $fault_app ]] && git -C "$app_git" worktree remove --force "$fault_app" >/dev/null 2>&1 || true
}
trap cleanup_worktrees EXIT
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

node --experimental-strip-types --input-type=module - "$here/plan.mjs" "$app" <<'JS' >"$run/contract-known-good.log" 2>&1
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {assertAppContract}=await import(pathToFileURL(process.argv[2]));
assert.equal(assertAppContract(process.argv[3]).version,1);
JS
app_git=$(git -C "$app" rev-parse --show-toplevel)
mismatch_app="$run/contract-mismatch-app"
git -C "$app_git" worktree add --detach "$mismatch_app" "$(git -C "$app" rev-parse HEAD)" >"$run/contract-worktree.log" 2>&1
ln -s "$app/node_modules" "$mismatch_app/node_modules"
python3 - "$mismatch_app/src/app/demo/index.tsx" <<'PY'
from pathlib import Path
import sys
path=Path(sys.argv[1]);source=path.read_text()
needle='export const contract={version:1,'
if needle not in source: raise SystemExit('Known-good App contract source shape changed; cannot synthesize mismatch safely')
path.write_text(source.replace(needle,'export const contract={version:2,',1))
PY
if ASTRID_DEMO_PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()') \
  "$here/local.sh" "$mismatch_app" "$run/contract-mismatch" inspect --demo passing-shapes >"$run/contract-mismatch.log" 2>&1; then
  echo 'Synthetic mismatched App contract unexpectedly passed.' >&2
  exit 1
fi
if ! grep -Fq 'Unsupported App demo contract at' "$run/contract-mismatch.log" || ! grep -Fq 'requires App e895952e7e2b1b90701d8d50096c4bbc2ea474b8' "$run/contract-mismatch.log"; then
  echo 'Synthetic contract mismatch failed for an unexpected reason.' >&2
  cat "$run/contract-mismatch.log" >&2
  exit 1
fi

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
  case_app=$app
  if [[ $case == runtime-request ]]; then mode=full; fi
  if [[ $case == failure-as-success ]]; then
    # Test-only fault in an isolated App worktree: the authored failed action is
    # displayed as completed, so the pack guard must reject before publication.
    fault_app="$run/fault-app"
    git -C "$app_git" worktree add --detach "$fault_app" "$(git -C "$app" rev-parse HEAD)" >"$run/fault-worktree.log" 2>&1
    ln -s "$app/node_modules" "$fault_app/node_modules"
    python3 - "$fault_app/src/shared/components/conversation/actionGroupLogs.ts" <<'PY'
from pathlib import Path
import sys
path=Path(sys.argv[1]);source=path.read_text()
needle='export function actionStatus(pair: ConversationToolCallPair): string {\n'
fault="export function actionStatus(pair: ConversationToolCallPair): string {\n  if (pair.result?.tool_status === 'failed') return 'completed'; // APD-6 test-only presentation fault\n"
if source.count(needle)!=1: raise SystemExit('Could not apply isolated failed-action presentation fault')
path.write_text(source.replace(needle,fault,1))
PY
    git -C "$fault_app" rev-parse HEAD >"$run/fault-app-base.txt"
    git -C "$fault_app" diff -- src/shared/components/conversation/actionGroupLogs.ts >"$run/fault-app-presentation.patch"
    case_app=$fault_app
    mode=full
  fi
  if "$here/local.sh" "$case_app" "$out" "$mode" --demo "$case" >"$run/invalid-$case.log" 2>&1; then
    echo "Invalid fixture unexpectedly captured: $case" >&2
    exit 1
  fi
  case "$case" in
    unknown-cue) pattern="$.poses[0].typo: unknown key" ;;
    failure-as-success) pattern="Conversation action failed-render status mismatch at output" ;;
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
  if [[ $case == failure-as-success ]] && ! grep -Fq "expected failed, observed finished" "$run/invalid-$case.log"; then
    echo "Failure-as-success did not report the expected failed-to-finished mismatch." >&2
    cat "$run/invalid-$case.log" >&2
    exit 1
  fi
  if find "$out" -type f \( -name '*.mp4' -o -name 'receipt.json' -o -name 'smoke-receipt.json' -o -name '*.pending.json' \) -print -quit | grep -q .; then
    echo "Invalid fixture left a published capture artifact: $case" >&2
    exit 1
  fi
done
git -C "$app_git" worktree remove --force "$mismatch_app"
if [[ -d "$run/fault-app" ]]; then git -C "$app_git" worktree remove --force "$run/fault-app"; fi
printf 'APD-6 capture proof passed. Evidence: %s\n' "$run"
