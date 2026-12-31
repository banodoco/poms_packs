# poms_packs

This repository contains optional Astrid packs. Each pack lives in one
top-level directory named for its pack id:

```text
poms_packs/
├── <pack-id>/
│   ├── pack.yaml
│   ├── actions/
│   ├── shared/
│   ├── resources/       # when needed
└── .github/workflows/   # repository CI
```

The folder basename and `pack.yaml`'s `id` must match. The Python import
identity is `astrid.packs.<pack-id>`; packs are not installed as separate
Python distributions. A pack imports its own modules through that identity,
uses public Astrid APIs, and declares other pack dependencies in
`dependencies.packs`. Pack-specific development tests live under
`tests/<pack-id>/` (where `tests/integration/test_install_each_pack.py` looks
for them); cross-pack integration tests belong under `tests/integration/`.

A pack may also ship a browser panel. Its entry and the manifest beside it live
in the pack's `ui/` folder, and its JavaScript tests run through astrid-app's
test runner, which loads `tests/<pack-id>/*.test.{ts,tsx}` from the checkout
`ASTRID_POMS_CHECKOUT` names — this repository has no JavaScript runner of its
own. `recorder` is the first pack here with one.

## Release 19 Steerable Motion test snapshot

`steerable_motion` recommends four removable companions, `nkd`, `ramp`, `dials`
and `context_smashing`. The two requested roots are `astrid_motion` and
`steerable_motion`. Retake remains an independent caller. The older
`h3_nkd_steering` source stays available for recovery and has no test group pin.

The [source record](evidence/steerable_motion.json) identifies the upstream
commit, source paths, original and staged digests, node licenses and worker
pins. Regenerate the five packs together. Make changes in Steerable-Motion
before updating the pinned revision in the [generator](tools/steerable_motion_snapshot.py).

Use an Agent environment with bundled-source support (Plan 142 PK-10) and
a full local Steerable-Motion Git repository containing the release commit.
From the root of this checkout, run

```sh
export STEERABLE_MOTION_REPO=/path/to/Steerable-Motion
scratch=$(mktemp -d)
python tools/steerable_motion_snapshot.py "$STEERABLE_MOTION_REPO" "$scratch/build" \
  --commit "$(git rev-parse HEAD)" > "$scratch/pack-group.json"
python -m pytest -q -o addopts= tests/integration/test_steerable_motion_snapshot.py
```

The generator keeps the unmodified projection under `upstream/`. As in the
EX-5 stock fixture, the installable `direct/` tree excludes development tests
and Git ignore rules. Its manifests leave worker code out of the Agent
environment. Context Smashing declares the PyYAML dependency its adapter
imports. The Agent generates the matching `flat/` pack directories. The two
worker sources remain separate under `workers/`, including the scoped Omni
Reference Blend entry and its notice. No model or worker is provisioned.

**Both worker entries are unprovisioned.** Context Smashing's `scoped_entry`
resolves from the separate `workers/` root. Dials keeps its external
`loader_source` commit and subpath. The copy under `workers/` is checked
against that loader's Git blob. Neither directory is an installed pack.
Leave both execution paths disabled until the worker sources and required
assets have been admitted and the live checks have passed.

The command checks the committed files against the regenerated snapshot and
emits local test pins. Keep that fragment in scratch. `--github-preview` only
changes the URL for offline App schema tests. A local Git commit has no
published URL. A release manifest needs the reviewed distribution commit,
fresh verification and separate approval.

## PIN

The installer writes a root-level `PIN` in each installed copy containing one
newline-terminated JSON object. Source packs in this repository do not commit PIN files. It records install provenance and is distinct from the Git tree id.
The `digest` is the `pack-tree-v1` source digest; the root `PIN` itself is
excluded from that digest. Never put credentials or other secrets in a PIN.

```json
{"version":1,"source":"https://github.com/banodoco/poms_packs.git#<pack-id>","commit":"<full-40-character-git-commit>","digest_rule":"pack-tree-v1","digest":"<full-lowercase-sha256>","origin":"user"}
```

`origin` is one of `default`, `user`, `folder`, or `personal`. Repository
release pins use a full resolved commit and digest. Folder and personal
installs use a local file URI and null `commit` and `digest`; they remain
visibly unpinned. These fields describe the source/install; they are not a
runtime source-integrity gate. The installer owns PIN creation and updates.

## Personal packs

The `personal` pack is per-user data at `~/Astrid/packs/personal`. It is
created locally and is never stored or published in this repository. Do not
add personal code, effects, or user data here. A pack named `personal` is
reserved for that local directory.

## CI

The workflow in `.github/workflows/ci.yml` establishes the PR/push check
entry point. It is intentionally a placeholder while the pack folders and
their focused checks are being moved here. Add each pack's focused tests and
the shared manifest/import checks as those checks become available; do not
replace them with a full-suite run.

## Installation proof

The integration test uses the real `astrid packs add` transaction against this
repository's committed HEAD in an isolated home and selected collection root.
Run it with `ASTRID_AGENT_BIN` pointing to the Agent executable and
`ASTRID_AGENT_PYTHON` to the Python environment with its locked dependencies.
The Agent must no longer ship the moved packs, and the host must provision the
required locked dependencies. For example:

```sh
ASTRID_POMS_ROOT="$PWD" ASTRID_AGENT_BIN=/path/to/astrid \
ASTRID_AGENT_PYTHON=/path/to/python /path/to/python -m pytest -q \
  tests/integration/test_install_each_pack.py
```

This source-checkout smoke is separate from the final installed-wheel journey.
Missing packs, dependencies, or pack-specific tests fail the corresponding case.
