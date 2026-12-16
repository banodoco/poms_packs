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
