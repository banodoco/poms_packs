"""Installed discovery and cross-pack references for the staged Retake pack.

Retake is staged as its own poms_packs pack, moved out of the Astrid Agent H3
donor (``astrid/packs/h3_av/docs/retake`` at ``20a90665``). These checks run
against this checkout with the donor hidden: the pack must be discovered on its
own, every declared document must exist, and the documents' references to
Timeline, Rendering, SAM Audio and H3 must resolve to a pinned destination or
explain that the tool is unavailable.
"""
from __future__ import annotations

import re
import shutil
from pathlib import Path

import yaml

from astrid.core.pack.canonical import validate_canonical_pack
from astrid.core.pack.loader import discover_packs
from astrid.core.pack.validate import validate_pack
from astrid.skills.discovery import list_extras, list_skills

REPO_ROOT = Path(__file__).resolve().parents[1]
PACK_ROOT = REPO_ROOT / "retake"

# The parent, eight workstreams, checklist, method table, previs playbook and
# staging notes, moved together from the donor.
STAGED_DOCUMENTS = (
    "docs/SKILL.md",
    "docs/setup/SKILL.md",
    "docs/story/SKILL.md",
    "docs/previs/SKILL.md",
    "docs/shots/SKILL.md",
    "docs/materials/SKILL.md",
    "docs/voice/SKILL.md",
    "docs/takes/SKILL.md",
    "docs/finish/SKILL.md",
    "docs/checklist.md",
    "docs/shots/shot-types.md",
    "docs/previs/playbook.md",
    "docs/previs/staging.md",
)

# The eight workstream skills the pack registers beside its parent skill.
WORKSTREAM_SKILL_IDS = (
    "retake-setup",
    "retake-story",
    "retake-previs",
    "retake-shots",
    "retake-materials",
    "retake-voice",
    "retake-takes",
    "retake-finish",
)

# The nine skill ids the donor published; the pack documents where each moved.
OLD_SKILL_IDS = (
    "h3_av-retake",
    "h3_av-retake-setup",
    "h3_av-retake-story",
    "h3_av-retake-previs",
    "h3_av-retake-shots",
    "h3_av-retake-materials",
    "h3_av-retake-voice",
    "h3_av-retake-takes",
    "h3_av-retake-finish",
)

# The Agent revision the moved documents pin their cross-pack links to.
AGENT_PIN = "20a90665a9f9c14fa14efca9e54fde4ef38cec4a"
AGENT_PACKS = f"https://github.com/banodoco/astrid-agent/blob/{AGENT_PIN}/astrid/packs/"

_LINK = re.compile(r"\]\(([^)\s]+)\)")


def _documents() -> list[tuple[str, str]]:
    return [(rel, (PACK_ROOT / rel).read_text(encoding="utf-8")) for rel in STAGED_DOCUMENTS]


def test_pack_validates_and_declares_exactly_the_staged_documents() -> None:
    errors, _warnings = validate_pack(PACK_ROOT)
    assert errors == []

    entry = validate_canonical_pack(PACK_ROOT)
    assert entry.definition.id == "retake"
    documentation = entry.definition.documentation
    assert (documentation.kind, documentation.path) == ("skill", "docs/SKILL.md")
    assert {resource.path for resource in entry.resources} == set(STAGED_DOCUMENTS)
    for rel in STAGED_DOCUMENTS:
        assert (PACK_ROOT / rel).is_file(), rel


def test_pack_is_discovered_and_registers_its_skills_with_the_donor_hidden(pack_test_root: Path) -> None:
    manifest = yaml.safe_load((PACK_ROOT / "pack.yaml").read_text(encoding="utf-8"))
    assert "h3_av" not in (manifest.get("dependencies") or {}).get("packs", [])

    shutil.copytree(PACK_ROOT, pack_test_root / "retake")
    assert {path.name for path in pack_test_root.iterdir()} == {"retake"}

    assert {pack.id for pack in discover_packs(pack_test_root)} == {"retake"}
    mains = list_skills(pack_test_root)
    assert [descriptor.skill_id for descriptor in mains] == ["retake"]
    assert sorted(descriptor.skill_id for descriptor in list_extras(mains)) == sorted(WORKSTREAM_SKILL_IDS)


def test_every_document_link_stays_inside_the_pack_or_on_a_pinned_remote() -> None:
    for rel, text in _documents():
        for target in _LINK.findall(text):
            if target.startswith(("http://", "https://", "mailto:", "#")):
                continue
            resolved = (PACK_ROOT / rel).parent.joinpath(target.split("#", 1)[0]).resolve()
            assert resolved.is_relative_to(PACK_ROOT.resolve()), (rel, target)
            assert resolved.is_file(), (rel, target)


def test_timeline_and_rendering_references_resolve_to_pinned_documents() -> None:
    joined = "\n".join(text for _rel, text in _documents())
    for pack in ("timeline", "rendering"):
        assert re.search(rf"{re.escape(AGENT_PACKS)}{pack}/[A-Za-z0-9._/-]+", joined), pack


def test_sam_audio_and_h3_references_resolve_or_explain_unavailable_tools() -> None:
    joined = "\n".join(text for _rel, text in _documents())
    # SAM Audio and H3 ship with the separate generator pack, not this one.
    assert f"{AGENT_PACKS}h3_av/docs/workflows/sam-audio-separation.api.json" in joined
    assert f"{AGENT_PACKS}h3_av/docs/SKILL.md" in joined
    # The generator pack is not installed here, so the documents must say so.
    assert re.search(r"\bunavailable\b", joined, re.IGNORECASE)
    assert "steerable_motion" in joined
    # No source-relative link may escape into the donor tree.
    assert not re.search(r"\]\(\.\./\.\./(?:\.\./)*h3_av/", joined)


def test_documents_record_the_old_skill_destinations() -> None:
    joined = "\n".join(text for _rel, text in _documents())
    for old in OLD_SKILL_IDS:
        assert f"`{old}`" in joined, old
    assert "h3_av.recast-checklist" in joined


# The RT-3a installed inventory (astrid-agent a2682d9ea, tests/fixtures/retake/retake): the
# thirteen documents and the manifest the Agent installs Retake from, with the sha256 of
# each file RT-3b1 leaves as RT-1 staged it. A file RT-3b1 changed is listed with no hash.
INSTALLED_INVENTORY = {
    "docs/SKILL.md": None,
    "docs/checklist.md": "8d41b4c7b810a4d27898115aff8082ba846b1249cd2704e73e8a29748cc499b5",
    "docs/finish/SKILL.md": "240c957a7c2b5767734b5595817f0ccffedfcfcebe9f1e9b50c75c3e3f06c15a",
    "docs/materials/SKILL.md": "08e104a5dac3bfa3ea7d4e3701e53ca1060eff99878807dcc2b461f0a9eed81f",
    "docs/previs/SKILL.md": "e44575326aea239d5a72e87caa8b6b9a42e6a16eed04cba6ef7aab32c5fb9806",
    "docs/previs/playbook.md": "f47bc9e63e55ce675ca4c55452eed53dd62fff237cd2a272bec32348c8e3cb31",
    "docs/previs/staging.md": "f28252625b7dcd71427ea369cac9389a4459407a1243d6988387bee0f15b39a8",
    "docs/setup/SKILL.md": "cc3588c31fed648fb4af0e301437433a598c5d749826e80cead8d6f3517242a9",
    "docs/shots/SKILL.md": None,
    "docs/shots/shot-types.md": "815271921ac64cba0857293bc6ca2a9277fb19f0d453a5732bd323be038b9689",
    "docs/story/SKILL.md": "cb03a2f85b0eb540e6e4e00cffd62c8496326ee201e5c2740ffde2d82695b723",
    "docs/takes/SKILL.md": None,
    "docs/voice/SKILL.md": "ea85392c379cf462f809069c04058cdabc34de9c46fa2c8ce44a562fa1ca662e",
    "pack.yaml": None,
}


def test_published_pack_matches_the_installed_inventory_and_ships_no_code() -> None:
    import hashlib

    published = {path.relative_to(PACK_ROOT).as_posix() for path in PACK_ROOT.rglob("*") if path.is_file()}
    # The same fourteen files the Agent installs: nothing added, nothing dropped.
    assert published == set(INSTALLED_INVENTORY)
    for rel, digest in INSTALLED_INVENTORY.items():
        if digest is not None:
            assert hashlib.sha256((PACK_ROOT / rel).read_bytes()).hexdigest() == digest, rel
    # Retake ships only prose and its manifest. The generator tree reviewed at Steerable-Motion
    # 1b18a647 carries the code and holds no Retake document, so none moves back into it.
    assert {Path(rel).suffix for rel in published} <= {".md", ".yaml"}
    manifest = yaml.safe_load((PACK_ROOT / "pack.yaml").read_text(encoding="utf-8"))
    assert manifest["permissions"] == [] and "dependencies" not in manifest
