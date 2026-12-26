"""Retake's public use of the generator pack, proved on the PK-1 fixture through PK-5.

Retake declares one optional public call in its manifest (``agent.calls``). These
checks read that declaration, build the PK-1 caller world on fixtures under
``tmp_path`` (no real home, pack, project config or job), and ask the host the way
Retake's takes workstream does: preflight, then recheck the selection at submit.
Fixtures stand in until the real lane join: every host hook records its own call
and every provider hook raises on import, so "nothing but the authorized host ran"
is observed. The assertions pin the Retake documents' remedies to the answers the
host really gives.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace

import pytest
import yaml

from astrid.core.extensions import registry as reg
from astrid.core.extensions.registry import ExtensionRegistry
from astrid.core.extensions.scopes import Root
from astrid.core.pack.capabilities import CHOOSE, CONFLICT, NONE, OK, UNAVAILABLE, preflight, recheck_selection
from astrid.core.pack.relationships import (
    SHARED_CALLER_FIXTURE,
    SHARED_CALLER_SCHEMA,
    build_relationship_view,
    public_call,
)
from astrid.core.pack.transaction import GroupSnapshot

REPO_ROOT = Path(__file__).resolve().parents[1]
PACK_ROOT = REPO_ROOT / "retake"
DOCS = PACK_ROOT / "docs"

POINT = """description: {description}
version: 1
min_supported: 1
side: agent
cardinality: many
effects_allowed: [none, read]
protocol: {protocol}
schema:
  type: object
  additionalProperties: false
  properties:
    operations:
      type: array
      minItems: 1
      items: {{type: object}}
    preflight: {{type: string}}
    entries: {{type: array}}
"""
PROTOCOL_BODY = 'class Provider:\n    """Never resolved: only ``entry()`` imports it."""\n'
HOST_HOOK = (
    "import json\n"
    "from pathlib import Path\n"
    "_LOG = Path({log!r})\n"
    "def preflight(*, query, shot):\n"
    "    with _LOG.open('a', encoding='utf-8') as handle:\n"
    "        handle.write(json.dumps({{'query': query, 'shot': shot}}, sort_keys=True) + '\\n')\n"
    "    return {{'applicable': True, 'components': ['image', 'video'], 'limits': [], 'reason': '', 'fix': ''}}\n"
)
PROVIDER_BOOM = (
    "from pathlib import Path\n"
    "Path({log!r}).write_text('imported', encoding='utf-8')\n"
    "raise RuntimeError('a provider is never run by preflight')\n"
)
PROVIDERS = ("ramp", "alternate")
PACKS = ("steerable_motion", "retake", *PROVIDERS)


@dataclass(frozen=True)
class _Record:
    id: str
    pack_dir: Path

    @property
    def pack(self) -> SimpleNamespace:
        return SimpleNamespace(version="1.0.0")


def _write(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def _declared_calls() -> list[dict]:
    manifest = yaml.safe_load((PACK_ROOT / "pack.yaml").read_text(encoding="utf-8"))
    return [{"caller": manifest["id"], **call} for call in manifest["agent"]["calls"]]


def _build(tmp_path: Path, monkeypatch, *, disabled=frozenset()) -> SimpleNamespace:
    """The PK-1 caller world: the host, two strength providers and the real Retake manifest."""
    monkeypatch.setattr(reg, "disabled_ids", lambda: frozenset(disabled))
    packs, logs = tmp_path / "packs", tmp_path / "logs"
    logs.mkdir()
    host_log = logs / "steerable_motion.log"

    _write(packs / "steerable_motion/extensions/points/workflows.yaml",
           POINT.format(description="Video host workflow surface.", protocol="data"))
    _write(packs / "steerable_motion/extensions/points/provider.yaml",
           POINT.format(description="Video host provider surface.", protocol="protocol.py:Provider"))
    _write(packs / "steerable_motion/extensions/points/protocol.py", PROTOCOL_BODY)
    _write(packs / "steerable_motion/extensions/steerable_motion.workflows/hooks.py",
           HOST_HOOK.format(log=str(host_log)))
    _write(packs / "steerable_motion/extensions/steerable_motion.workflows/h3.yaml",
           "api: 1\nsummary: The video host entry.\nexample: run it\neffects: none\n"
           "preflight: hooks.py:preflight\n"
           'entries: [{"id": "h3", "kind": "video", "modes": ["t2v"]}]\n')
    for provider in PROVIDERS:
        _write(packs / provider / "extensions/steerable_motion.provider" / f"{provider}.yaml",
               f"api: 1\nsummary: {provider} strength.\nexample: run it\neffects: none\n"
               'operations: [{"operation": "reference.strength", "version": 1}]\n')
        _write(packs / provider / "extensions/steerable_motion.provider/hooks.py",
               PROVIDER_BOOM.format(log=str(logs / f"{provider}.log")))

    call = _declared_calls()[0]
    entries = [{
        "id": call["entry"], "kind": "video", "modes": ["t2v"], "source": "workflow",
        "contribution": "steerable_motion.h3", "pack_root": str(packs / "steerable_motion"),
        "preflight": "hooks.py:preflight",
        "operations": [{"operation": call["operation"], "version": call["version"],
                       "components": ["image", "video"], "schema": dict(SHARED_CALLER_SCHEMA)}],
    }]
    index = {"packs": [
        {"pack_id": "steerable_motion", "dependencies": {"packs": []},
         "normal_entrypoints": ["generate video --entry h3"]},
        {"pack_id": "retake", "dependencies": {"packs": []}, "normal_entrypoints": []},
        {"pack_id": "ramp", "dependencies": {"packs": ["steerable_motion"]}},
        {"pack_id": "alternate", "dependencies": {"packs": ["steerable_motion"]}},
    ]}

    def group(revision: int) -> GroupSnapshot:
        return GroupSnapshot(
            transaction_id=f"{revision:032x}", revision=revision,
            paths={pack_id: packs / pack_id for pack_id in PACKS}, removals=(),
            admissions={pack_id: {"packId": pack_id, "committedRevision": revision,
                                  "transactionId": f"{revision:032x}"} for pack_id in PACKS},
            refresh_pending=False, pins={})

    registry = ExtensionRegistry(
        roots=[Root("installed", packs, True, "test pack")],
        sdk_root=tmp_path / "no-sdk" / "extensions",
        discover=lambda **_: [_Record(pack_id, packs / pack_id) for pack_id in PACKS],
    ).load()
    shot = {"occurrence": "shot-7", "revision": "r12",
            "inputs": [{"input_id": "street", "component": "image", "media": "m2"}]}
    return SimpleNamespace(packs=packs, logs=logs, host_log=host_log, registry=registry, index=index,
                           entries=entries, group=group, shot=shot, call=call)


@pytest.fixture
def world(tmp_path, monkeypatch):
    return _build(tmp_path, monkeypatch)


def _query(world: SimpleNamespace, **overrides) -> dict:
    """The query Retake sends: its declared call, plus the shot's input."""
    call = world.call
    base = {"host": call["host"], "entry": call["entry"], "operation": call["operation"],
            "version": call["version"], "shot_occurrence": "shot-7", "input_id": "street",
            "component": "image", "expected_revision": "r12"}
    base.update(overrides)
    return base


def _ask(world: SimpleNamespace, revision: int = 3, **overrides) -> dict:
    return preflight(_query(world, **overrides), registry=world.registry, index=world.index,
                     entries=world.entries, group=world.group(revision), shot=world.shot)


def _recheck(world: SimpleNamespace, selection: dict, revision: int = 3) -> dict:
    return recheck_selection(selection, registry=world.registry, index=world.index,
                             entries=world.entries, group=world.group(revision), shot=world.shot)


def _selection(world: SimpleNamespace, preview: dict, provider: str = "ramp.ramp") -> dict:
    digest = next(row["digest"] for row in preview["choices"] if row["provider"] == provider)
    return {**_query(world), "provider": provider, "digest": digest,
            "selection_revision": preview["selection_revision"]}


def _doc(relative: str) -> str:
    return " ".join((DOCS / relative).read_text(encoding="utf-8").split())


# ---------------------------------------------------------------- the declaration


def test_manifest_declares_the_pk1_public_call_and_no_hard_edge(world) -> None:
    calls = _declared_calls()
    assert [public_call(call).identity for call in calls] == [SHARED_CALLER_FIXTURE.identity]
    assert calls[0]["caller"] == SHARED_CALLER_FIXTURE.caller
    assert calls[0]["summary"] == SHARED_CALLER_FIXTURE.summary

    # Optional use: the generator is never a requirement or a recommended companion.
    manifest = yaml.safe_load((PACK_ROOT / "pack.yaml").read_text(encoding="utf-8"))
    assert "steerable_motion" not in (manifest.get("dependencies") or {}).get("packs", [])
    assert "steerable_motion" not in manifest.get("default_addons", [])

    view = build_relationship_view(registry=world.registry, group=world.group(3), index=world.index,
                                   calls=calls)
    row = next(item for item in view["packs"] if item["pack_id"] == "retake")
    assert row["requires"] == [] and row["used_by"] == []
    assert [(item["host"], item["entry"], item["operation"], item["version"]) for item in row["calls"]] == [
        SHARED_CALLER_FIXTURE.identity]
    host = next(item for item in view["packs"] if item["pack_id"] == "steerable_motion")
    assert "retake" not in host["required_by"]
    assert view["problems"] == []


# ---------------------------------------------------------------- PK-5 on the fixture


def test_ambiguous_provider_is_a_choice_retake_never_makes(world) -> None:
    answer = _ask(world)
    assert answer["status"] == CHOOSE
    assert [row["provider"] for row in answer["choices"]] == ["alternate.alternate", "ramp.ramp"]
    assert answer["schema"] == SHARED_CALLER_SCHEMA
    assert answer["selection_revision"] and answer["remedies"] == []

    # A selection that names no provider is refused; nothing is picked for the creator.
    selection = {**_query(world), "selection_revision": answer["selection_revision"]}
    with pytest.raises(ValueError, match="provider"):
        _recheck(world, selection)

    # Only the authorized host ran; no provider was imported and no job exists.
    assert [json.loads(line)["query"]["entry"] for line in world.host_log.read_text().splitlines()] == ["h3"]
    assert sorted(path.name for path in world.logs.iterdir()) == ["steerable_motion.log"]
    assert not [key for key in answer if "job" in key or "attempt" in key or "receipt" in key]

    # The takes workstream tells the creator to choose, with the statuses the host returns.
    takes = _doc("takes/SKILL.md")
    assert "`choose`" in takes and "Never pick one for the creator" in takes


def test_decline_keeps_stock_generation_without_any_job_or_provider(world, monkeypatch) -> None:
    assert _ask(world)["status"] == CHOOSE
    # The creator declines every choice: Retake submits and rechecks nothing, so only the one
    # preview call reached the host and no provider code was imported.
    assert len(world.host_log.read_text().splitlines()) == 1
    assert sorted(path.name for path in world.logs.iterdir()) == ["steerable_motion.log"]

    # With no provider admitted the host itself says stock generation stays usable.
    monkeypatch.setattr(reg, "disabled_ids", lambda: frozenset({"ramp.ramp", "alternate.alternate"}))
    world.registry.load()
    declined = _ask(world)
    assert declined["status"] == NONE
    assert declined["choices"] == [] and declined["selection_revision"]
    assert "stock generation stays usable" in declined["remedies"][0]["fix"]
    assert declined["applicability"]["applicable"] is True

    takes = _doc("takes/SKILL.md")
    assert "A creator who declines keeps stock generation" in takes
    assert "stock generation stays usable" in takes


def test_stale_selection_is_refused_with_its_intent_kept(world) -> None:
    preview = _ask(world)
    selection = _selection(world, preview)
    assert _recheck(world, selection)["status"] == OK

    moved = _recheck(world, selection, revision=4)
    assert moved["status"] == CONFLICT
    assert moved["intent"]["provider"] == "ramp.ramp"
    assert "binding" not in moved
    assert "preview the operation again" in moved["remedies"][0]["fix"]

    # A shot edited since the preview is refused by the host before any provider is considered.
    edited = _ask(world, expected_revision="r11")
    assert edited["status"] == CONFLICT and "r11" in edited["remedies"][0]["reason"]
    assert edited["choices"] == []

    takes = _doc("takes/SKILL.md")
    assert "preview the operation again" in takes.lower()
    assert "`conflict`" in takes


def test_unavailable_saved_effect_blocks_only_its_request_and_exposes_the_remedy(world, monkeypatch) -> None:
    preview = _ask(world)
    saved = _selection(world, preview)
    assert _recheck(world, saved)["status"] == OK

    monkeypatch.setattr(reg, "disabled_ids", lambda: frozenset({"ramp.ramp"}))
    world.registry.load()
    rechecked = _recheck(world, saved)
    assert rechecked["status"] == UNAVAILABLE
    # The saved intent survives untouched and nothing is substituted.
    assert rechecked["intent"] == {"operation": "reference.strength", "version": 1,
                                   "provider": "ramp.ramp", "digest": saved["digest"]}
    assert "binding" not in rechecked
    assert "restore the pinned provider" in rechecked["remedies"][0]["fix"]
    assert "ramp.ramp is disabled" in json.dumps(rechecked["limitations"])

    # Every part of that remedy is one Retake gives the creator, in the same order.
    takes = _doc("takes/SKILL.md")
    section = takes[takes.index("A saved effect that is no longer available"):]
    positions = [section.lower().index(step) for step in (
        "restore the pinned provider", "preview the operation again", "generate the take without the effect")]
    assert positions == sorted(positions)
    assert "Never substitute another provider silently" in section

    # A request that does not ask for the effect is unaffected: the host still answers it.
    other = _ask(world)
    assert other["status"] == OK and [row["provider"] for row in other["choices"]] == ["alternate.alternate"]


def test_stock_request_needs_no_provider_and_asks_no_host(world) -> None:
    # A request that never asks for the effect is never preflighted.
    assert not world.host_log.exists()
    parent = _doc("SKILL.md")
    assert "Retake installs and opens with the generator, a strength provider or RAMP absent" in parent
    assert "never imports a provider or a private H3 module" in parent


# ---------------------------------------------------------------- method checks


def test_method_checks_live_in_retake_and_cover_every_method() -> None:
    shots = (DOCS / "shots/SKILL.md").read_text(encoding="utf-8")
    assert "### Method checks" in shots
    section = shots[shots.index("### Method checks"):shots.index("**Checklist:** S3.1")]
    for code in ("K", "V", "LC", "LM", "R", "M", "E"):
        assert re.search(rf"`{code}`", section), code
    assert "Every method has coverage" in section
    # The generator keeps field mapping and limits; Retake only checks that inputs fit the method.
    assert "does not check model limits" in " ".join(section.split())
    assert "steerable_motion" in section
    # Routed from the parent skill, and not duplicated into a second home.
    parent = (DOCS / "SKILL.md").read_text(encoding="utf-8")
    assert "shots/SKILL.md#method-checks" in parent
    assert "takes/SKILL.md#optional-reference-strength" in parent
    assert "takes/SKILL.md#a-saved-effect-that-is-no-longer-available" in parent
