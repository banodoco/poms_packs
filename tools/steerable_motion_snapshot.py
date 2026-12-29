"""Reproduce the Release 19 Steerable Motion test snapshot from a local Git mirror.

Run with a PK-10 capable Astrid Agent. Nothing is installed, uploaded or published.
The output directory must be new. With --commit, verify that exact poms_packs
revision before emitting the six-pack manifest fragment on stdout.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path

from astrid.core.pack.identity import pack_digest
from astrid.core.pack.install import BundleLayout, resolve_bundle, write_flat_release_tree
from astrid.core.pack.manifest import load_manifest_mapping
from astrid.core.pack.release_manifest import bundle_release_pins, release_pins

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "8806951a05fa03a98909856762b268ccbbae5ec2"
POMS_REPO = "https://github.com/banodoco/poms_packs"
MOTION_TREE = "9668568025190d0a8b5742cda0aec32ffaf9d5d0"
MOTION_DIGEST = "be6abd1feb9759eca56364c6a2ccded470977aaf965a8e208cdd4f1bedcf77cf"
HOST = "steerable_motion"
ADDONS = ("nkd", "ramp", "dials", "context_smashing")
WORKERS = {
    "dials": {"__init__.py"},
    "context_smashing": {"__init__.py", "reference_blend.py", "reference_curve.py"},
}
EVIDENCE = Path("evidence/steerable_motion.json")


def write_record(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def separate_worker(pack: Path, workers: Path) -> None:
    """Keep source-only ComfyUI code out of the Agent's Python environment."""
    manifest = pack / "pack.yaml"
    data = load_manifest_mapping(manifest)
    worker = pack / "comfy_nodes"
    resources = [r for r in data["resources"] if r["path"].startswith("comfy_nodes/")]
    expected = WORKERS[pack.name]
    if ({p.name for p in worker.iterdir() if p.is_file()} != expected
            or any(p.is_dir() for p in worker.iterdir())
            or {r["path"] for r in resources} != {f"comfy_nodes/{name}" for name in expected}
            or any(r["kind"] != "implementation" for r in resources)):
        raise ValueError(f"Unreviewed worker contents in {pack.name}")
    destination = workers / pack.name
    destination.mkdir(parents=True)
    worker.rename(destination / worker.name)
    data["resources"] = [r for r in data["resources"] if r not in resources]
    if pack.name == "context_smashing":
        shutil.copyfile(pack / "NOTICE", destination / "NOTICE")
        # omni_installed.py reads contribution metadata with yaml.safe_load.
        data["dependencies"]["python_requirements"] = ["PyYAML>=6"]
    write_record(manifest, data)


def stage(source: Path, output: Path) -> BundleLayout:
    """Keep the original projection and the exact, separately installable payloads."""
    output.mkdir()
    output = output.resolve()
    original = resolve_bundle(source.resolve(), revision=UPSTREAM)
    if (original.revision != UPSTREAM or original.host != HOST
            or set(original.children) != set(ADDONS)):
        raise ValueError("Expected the pinned host and its four companions")
    raw, direct, flat = output / "upstream", output / "direct", output / "flat"
    write_flat_release_tree(original, raw)
    defaults = load_manifest_mapping(raw / HOST / "pack.yaml").get("default_addons")
    if defaults != list(ADDONS):
        raise ValueError("Unexpected Steerable Motion default selection")

    records = {}
    for name in original.pack_ids():
        src = raw / name
        pack = direct / original.subpath(name)
        # Match the EX-5 packaging boundary. Only remove development files at
        # each pack root, retaining all runtime resources and author material.
        development = {".gitignore", "tests", "conftest.py", *(p.name for p in src.glob("test_*.py"))}
        shutil.copytree(src, pack, ignore=lambda path, _: development if Path(path) == src else set())
        item = records[name] = {
            "source_path": original.subpath(name),
            "upstream_digest": original.digests[name],
            "omitted_development_files": sorted(p.name for p in src.iterdir() if p.name in development),
        }
        if name != HOST:
            node = json.loads((src / "node-source.json").read_text(encoding="utf-8"))
            item["node"] = {key: node[key] for key in ("repository", "commit", "license")}
        if name in WORKERS:
            entry = "loader_source" if name == "dials" else "scoped_entry"
            worker = node[entry]
            if (worker["status"] != "source_only_unprovisioned"
                    or worker["subpath"] != f"{name}/comfy_nodes"
                    or worker["entry"] != "__init__.py"):
                raise ValueError(f"Unreviewed worker mapping in {name}")
            separate_worker(pack, output / "workers")
            item[entry] = worker
            item["worker_path"] = "workers/" + worker["subpath"]
            item["worker_digest"] = pack_digest(output / item["worker_path"])
            if name == "dials":
                loader = output / item["worker_path"] / worker["entry"]
                if git("hash-object", "--no-filters", str(loader)).strip() != worker["git_blob"]:
                    raise ValueError("Dials loader differs from its pinned source blob")
    candidate = resolve_bundle(direct)
    digests = write_flat_release_tree(candidate, flat)
    (output / "workers").rename(flat / "workers")
    for name, digest in digests.items():
        records[name]["digest"] = digest
    write_record(flat / EVIDENCE, {
        "repository": "https://github.com/banodoco/Steerable-Motion",
        "commit": UPSTREAM,
        "digest_rule": "pack-tree-v1",
        "packs": records,
    })
    return candidate


def git(*args: str) -> str:
    return subprocess.check_output(["git", "-C", str(ROOT), *args], text=True)


def checked_pins(layout: BundleLayout, flat: Path, commit: str, *, preview: bool = False) -> dict:
    """Bind the scratch pins to Git objects, even if a worktree has local edits."""
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git("cat-file", "-t", commit).strip() != "commit":
        raise ValueError("Expected a complete poms_packs commit SHA")
    if git("rev-parse", f"{commit}:astrid_motion").strip() != MOTION_TREE:
        raise ValueError("Astrid Motion changed")
    if pack_digest(ROOT / "astrid_motion") != MOTION_DIGEST:
        raise ValueError("Astrid Motion worktree differs from the release digest")
    if (flat / EVIDENCE).read_bytes() != (ROOT / EVIDENCE).read_bytes():
        raise ValueError("Generated source evidence differs from the reviewed snapshot")

    # Compare every Git blob and executable bit. This catches omitted or extra
    # tracked files, including files the digest rule intentionally excludes.
    paths = [*layout.pack_ids(), *(f"workers/{name}" for name in WORKERS)]
    tracked = git("ls-tree", "-rz", commit, "--", *paths).split("\0")
    files = sorted(p for path in paths for p in (flat / path).rglob("*") if p.is_file())
    blobs = git("hash-object", "--no-filters", "--", *(str(path.resolve()) for path in files)).splitlines()
    expected = {
        f"{'100755' if path.stat().st_mode & 0o111 else '100644'} blob {blob}\t{path.relative_to(flat).as_posix()}"
        for path, blob in zip(files, blobs, strict=True)
    }
    if expected != set(filter(None, tracked)):
        raise ValueError("Pinned Git payloads differ from the generated Steerable Motion snapshot")

    repo = POMS_REPO if preview else ROOT.as_uri()
    pins = bundle_release_pins(layout, repo=repo, commit=commit)
    motion = {"repo": repo, "commit": commit, "digest_rule": "pack-tree-v1", "digest": MOTION_DIGEST}
    fragment = {"packs": {"astrid_motion": motion, **pins}, "requested_packs": ["astrid_motion", HOST]}
    release_pins(fragment)
    return fragment


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Local Steerable-Motion repository with the pinned commit")
    parser.add_argument("output", type=Path, help="New directory for upstream, direct and flat trees")
    parser.add_argument("--commit", help="Exact local poms_packs commit to verify and pin")
    parser.add_argument("--github-preview", action="store_true",
                        help="Use GitHub URLs for schema tests only. A local commit is unavailable there.")
    args = parser.parse_args()
    layout = stage(args.source, args.output)
    if args.commit:
        pins = checked_pins(layout, args.output / "flat", args.commit, preview=args.github_preview)
        print(json.dumps(pins, indent=2))


if __name__ == "__main__":
    main()
