"""CS-14 source-only checks; not a node import, schema capture or CPU footprint proof."""
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[3] / "dials"
PIN = "a0a8a8f6ebe3f2b78904a6a106501f1bfdcb3a0c"


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def test_exact_standalone_pin_and_conditional_class_inventory():
    source = load("node-source.json")
    contract = load("source-contract.json")
    assert source["repository"] == "https://github.com/matlowai/ComfyUI-Dials.git"
    assert source["commit"] == source["object_info"]["git_commit"] == contract["source_commit"] == PIN
    assert source["object_info"]["pack_slug"] == "ComfyUI-Dials"
    assert source["license"] == "AGPL-3.0"
    classes = contract["declared_classes"]
    original = set(classes["standalone_original"])
    rack = set(classes["rack_family"])
    assert original == {"DialsMakeDial", "DialsApplyDial", "DialsLoadDial", "DialsCombineDials", "DialsSaveDial"}
    assert rack == {"MAIDialRack", "MAIDialHoldMap", "MAIDialMake", "MAIDialMakeFromPictures", "MAIDialMakeFromVideos", "MAIDialCombine"}
    assert not original & rack
    assert set(source["object_info"]["classes"]) == rack - {"MAIDialHoldMap", "MAIDialCombine"}
    assert classes["rack_owner_when_mainodes_loadable"] == "ComfyUI-MAINodes"
    assert classes["rack_owner_otherwise"] == "ComfyUI-Dials"
    assert set(contract["source_blobs"]) == {"__init__.py", "ownership.py", "nodes.py", "dials/nodes.py", "dials/core.py", "dials/envelopes.py", "dials/blocks.py", "dials/timecurve.py", "dials/routes.py", "README.md", "LICENSE"}
    assert all(re.fullmatch(r"[0-9a-f]{40}", digest) for digest in contract["source_blobs"].values())


def test_route_and_footprint_source_inventory_includes_runtime_effects():
    contract = load("source-contract.json")
    routes = contract["worker_route_inventory"]
    assert len(routes) == len(set(routes)) == 12
    assert {route for route in routes if route.startswith("POST ")} == {
        "POST /mainodes/dials/presets/{name}", "POST /mainodes/dials/geometry",
        "POST /mainodes/dials/interactions", "POST /mainodes/dials/info", "POST /mainodes/dials/editor/export",
    }
    assert all("/mainodes/dials/" in route for route in routes)
    surfaces = {row["case"]: row["surface"] for row in contract["rack_source_surfaces"]}
    assert surfaces["pre_refiner"] == "weights:diffusion_model.condition_proj.bias"
    assert surfaces["constant_post_refiner"] == "wrapper:diffusion_model/mai_dial_post"
    for key, suffix in [("denoising_envelope", "mai_dial_envelopes"), ("clip_time_curve", "mai_dial_timecurve")]:
        assert surfaces[key] == f"wrapper:sampler_sample/{suffix}"
        assert surfaces[key + "_runtime"] == f"wrapper:diffusion_model/{suffix}"
    assert surfaces["block_profile"] == surfaces["block_envelope_runtime"] == "patch_replace:dit/('double_block', i)"
    assert contract["evidence_kind"] == "pinned_source_inspection_only"


def test_manifest_documents_optional_source_and_separates_asset_license():
    manifest = load("pack.yaml")
    contract = load("source-contract.json")
    assert manifest["id"] == ROOT.name == "dials"
    assert manifest["schema_version"] == 3 and manifest["pack_api"] == "2.0"
    assert manifest["status"] == "experimental"
    assert manifest["dependencies"]["packs"] == ["h3_av"]
    assert not manifest.get("default_addons")
    for resource in manifest["resources"]:
        assert (ROOT / resource["path"]).is_file()
    skill = ROOT / manifest["documentation"]["path"]
    assert skill.is_file()
    for section in ("## Make Dial", "## Dial library", "## Dial Rack"):
        assert section in skill.read_text(encoding="utf-8")
    assert (ROOT / "docs/templates/steer-a-shot-with-a-dial.md").is_file()
    assert contract["dial_info"]["version"] == 2
    assert contract["dial_info"]["strength_fields"] == ["useful", "overcook"]
    assert contract["dial_info"]["unknown_strength"] is None
    assert contract["asset_license"]["node_code"] == "AGPL-3.0"
    assert contract["asset_license"]["dial_weights"] == "MiniMax H3 Community License Agreement"
    assert not (ROOT / "PIN").exists()
    assert not list(ROOT.rglob("*.safetensors"))
