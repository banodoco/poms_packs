# Shared scene foundation — v0.21 (offline qualified scope)

Author destinations, not animations. Every object has a stable identity, media binding, canvas bounds, visibility and source clock. Preserve that identity when a clip becomes a card or a card becomes a clip. Do not reconstruct the previous scene as artwork or carry a screenshot of it.

## Layer boundaries

- `shared/scene/primitives.ts`: geometry, interpolation, easing, arrivals, parent-relative boxes and anchors. Existing Living Composition, Timeline, Activity, Continuous Sequence and Mink use these same math primitives.
- `shared/scene/objects.ts`: the resolved object and snapshot contract, lookup and anchors. No domain dependencies.
- `shared/scene/adapters.ts`: domain-specific projection of existing frame plans into the object contract, including structured graphs. Keep timeline and camera semantics in their respective domains.
- `shared/scene/graph.ts`: hierarchy, child positions and visibility/content cues, and relationships resolving from live boxes. `extensions/scene-recipes.ts` authors an agent reply using these ordinary nodes. Living Composition and the hierarchy compiler share the resolved contract and math, but their authored schemas and native renderers are still distinct.
- `shared/scene/handoff.ts`: validated identity and media-clock transitions. `shared/scene/boundary.ts` resolves authored endpoints and returns domain rendering plans plus shared transitions. The old `model.ts` is only a compatibility export.

## Author an offline project

Choose the domain with the right semantics. For a workflow explanation use an agent activity with a timeline, then a living composition with routed links. Keep IDs and media bindings the same. A scene manifest declares each authored spec, dependency, frame range and final cut. Declare an `entry` on the destination, naming the outgoing scene and existing IDs:

```json
{"from":"rough-timeline","frames":25,"objects":[{"id":"shot-a","start":0,"end":22}],"enter":["new-task"]}
```

This occupies the first 25 frames of the destination scene, not additional narration time. Use the existing final frame of the source and frame 24 of the destination. The shared compiler derives the exact source and destination positions. `clock: "advance"` is explicit and requires equal video identity/binding and matching absolute source-frame endpoints, separated by exactly `frames - 1`; default is a held source clock. `label-to-card` is an explicit representation change naming the target asset. The current live surface adapter handles composition cards and timeline strips, including a fully expanded activity timeline. It rejects unsupported surface/identity/clock combinations rather than inventing geometry. Arbitrary z-order/clipping and live moving background layers during transitions are not qualified.

`preview/render_scene.py` paints the objects from each domain renderer independently using real media and source clocks; the two domain chrome backgrounds fade. No endpoint-frame crops, manually drawn chrome, or screenshot plates. A small synthetic moving-media test proves actual changing video pixels through this path. The existing composition-to-timeline entry recipe remains intact.

`preview/render_project.py` is the common offline entry point. The project contains source assets, ordinary scene specifications, a `production.json` manifest, and a sound mix. Declare `recipe: "agent-reply"` with copy, capability list, and timing parameters; the runner resolves the nested graph. Declare `actorAnchorFrom` and a dependency to use its icon anchor. Declare `publishAsset` or `publishLastFrame` when a downstream scene consumes rendered material; `dependsOn` controls render order. The runner renders every scene, assembles boundaries, validates frame counts and writes a render receipt. A project should not implement its own frame renderer, crop handoffs or splice code.

Run from a project checkout:

```sh
python pack/preview/render_project.py specs/production.json --root .
```

The reusable pack provides the authoring helpers and preview engines; marketing owns narrative, media, timings and chosen destinations. The native Astrid element descriptors have not been extended for the graph/boundary authoring format. Do not equate offline proof with admission, managed-host playback, or native export.
