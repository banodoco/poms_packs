"""Offline checks for the five projected packs and the six-pack test group."""
from __future__ import annotations

import json
import os
from importlib.metadata import version
from itertools import product
from pathlib import Path

import pytest

from astrid.core.pack.defaults import select_default_addons
from astrid.core.pack.identity import pack_digest
from astrid.core.pack.manifest import load_manifest_mapping
from astrid.core.pack.release_manifest import install_release_manifest, verify_release_default
from astrid.core.pack.transaction import install_bundle
from astrid.core.pack.validate import validate_pack
from tools import steerable_motion_snapshot as snapshot

ROOT = snapshot.ROOT
HOST = snapshot.HOST
ADDONS = snapshot.ADDONS
RECORD = json.loads((ROOT / snapshot.EVIDENCE).read_text(encoding="utf-8"))


def test_snapshot_matches_the_recorded_group():
    assert RECORD["commit"] == snapshot.UPSTREAM
    assert set(RECORD["packs"]) == {HOST, *ADDONS}
    assert pack_digest(ROOT / "astrid_motion") == snapshot.MOTION_DIGEST
    for name, row in RECORD["packs"].items():
        pack = ROOT / name
        assert pack_digest(pack) == row["digest"]
        assert row["source_path"] == ("." if name == HOST else f"subpacks/{name}")
        assert not any((pack / path).exists() for path in ("subpacks", "tests", "comfy_nodes", "PIN"))
        errors, _ = validate_pack(pack)
        assert not errors
        manifest = load_manifest_mapping(pack / "pack.yaml")
        assert manifest["id"] == name
        if name == HOST:
            assert manifest["default_addons"] == list(ADDONS)
            assert not set(ADDONS).intersection(manifest["dependencies"]["packs"])
        else:
            assert HOST in manifest["dependencies"]["packs"]
            assert len(list((pack / "extensions/steerable_motion.provider").glob("*.yaml"))) == 1
            node = json.loads((pack / "node-source.json").read_text(encoding="utf-8"))
            assert row["node"] == {key: node[key] for key in ("repository", "commit", "license")}


def test_pinned_workers_stay_separate():
    for name, files in snapshot.WORKERS.items():
        row = RECORD["packs"][name]
        worker = ROOT / row["worker_path"]
        assert pack_digest(worker) == row["worker_digest"]
        assert {file.name for file in worker.glob("*.py")} == files
        source = row["loader_source" if name == "dials" else "scoped_entry"]
        assert source["status"] == "source_only_unprovisioned"
        assert worker == ROOT / "workers" / source["subpath"]
        assert (worker / source["entry"]).is_file()
    loader = RECORD["packs"]["dials"]["loader_source"]
    assert snapshot.git("hash-object", "workers/dials/comfy_nodes/__init__.py").strip() == loader["git_blob"]
    context = ROOT / "context_smashing"
    assert (context / "NOTICE").read_bytes() == (ROOT / "workers/context_smashing/NOTICE").read_bytes()
    source = json.loads((context / "node-source.json").read_text(encoding="utf-8"))
    assert source["scoped_entry"]["registers"] == ["H3ExperimentsOmniReferenceBlend"]
    assert (ROOT / "workers" / source["scoped_entry"]["subpath"]).is_dir()
    assert "PyYAML>=6" in load_manifest_mapping(context / "pack.yaml")["dependencies"]["python_requirements"]


@pytest.mark.opt_in
def test_rebuild_compare_and_install(tmp_path: Path):
    checkout = Path(os.environ["STEERABLE_MOTION_REPO"])
    output = tmp_path / "snapshot"
    layout = snapshot.stage(checkout, output)
    commit = snapshot.git("rev-parse", "HEAD").strip()
    fragment = snapshot.checked_pins(layout, output / "flat", commit)
    assert fragment["requested_packs"] == ["astrid_motion", HOST]
    pins = fragment["packs"]
    assert set(pins) == {"astrid_motion", HOST, *ADDONS}
    assert {pin["commit"] for pin in pins.values()} == {commit}
    assert {pin["repo"] for pin in pins.values()} == {ROOT.as_uri()}

    # The host stays independent of every subset of previously declined providers.
    staged = {name: (load_manifest_mapping(ROOT / name / "pack.yaml"), pin)
              for name, pin in pins.items()}
    roots = fragment["requested_packs"]
    for flags in product((False, True), repeat=len(ADDONS)):
        removed = frozenset(name for name, flag in zip(ADDONS, flags) if flag)
        selection = select_default_addons(
            requested=roots, hosts={name: staged[name][0] for name in roots},
            approved_pins=pins, staged=staged, source=ROOT.as_uri(), revision=commit,
            origin="default", installed_origins={}, removed=removed,
        )
        assert set(selection.pack_ids) == set(pins) - removed

    packages = {name: version(name) for name in ("vibecomfy", "pillow", "jsonschema", "referencing", "pyyaml")}
    direct = install_bundle(source=output / "direct", pack_ids=layout.pack_ids(),
                            packs_root=tmp_path / "direct", python_packages=packages)
    released = install_release_manifest(manifest=fragment, packs_root=tmp_path / "released",
                                        python_packages=packages)
    assert set(direct.paths) == {HOST, *ADDONS}
    assert set(released.paths) == set(pins)
    for name, pin in pins.items():
        verify_release_default(released.paths[name], pin)
        if name in direct.paths:
            assert pack_digest(direct.paths[name]) == pack_digest(released.paths[name]) == pin["digest"]

    (output / "flat" / "ramp" / "unexpected.py").write_text("extra = True\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Git payloads differ"):
        snapshot.checked_pins(layout, output / "flat", commit)
