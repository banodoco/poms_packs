---
name: astrid-video
description: Make recognisably Astrid creative explainers, product demonstrations and films with reusable editorial compositions and pixel-based effects.
---

# Astrid Video

**Sophisticated editorial design. Playful pixelated physics.** The content is slick; the magic is pixelated. **The mink inhabits the world; the pixels operate the world.** Treat the pixels as adaptive living tissue that acts on content: gather, carry, grip, reveal, connect and rest. A colony is a whole living body hidden behind its load, not a border around it. Treat the mink and crisp pixel effects as inhabitants of a contemporary, beautifully composed world, not a filter on the content. The viewer should understand the work even if every decorative animation is removed.

Start with the [one-page visual grammar](references/visual-grammar.png) and [mink character sheet](references/mink-character-guide.jpg). Use the owner's supplied art and actual creative evidence. Follow [visual language](references/visual-language.md) and [motion language](references/motion-language.md) and [living pixels](references/living-pixels.md) for every composition. The creator owns taste, narrative and feedback; the agent handles implementation through Astrid.

## Making a new video, end to end

1. **Story.** Shape the idea as a five-beat trick (Pledge, Stakes, Turn, Method, Prestige) and check it with show-don't-tell. See [explaining with Astrid](skills/explaining-with-astrid/SKILL.md).
2. **Plan.** Make a shot map, scratch narration with locked beats, and word onsets. See [directing Astrid videos](skills/directing-astrid-videos/SKILL.md).
3. **Beats.** Compose each beat with existing compositions and sequences (skills below). For the Stakes beat use the overwhelm primitives; for agent work use Agent at Work; for the real app use App Demo.
4. **Mink.** Mink performs only where he serves the story. Pick poses from the [pose catalog](../review/mink-performer/CATALOG.md); use UI character transitions for entering panels.
5. **Build.** Assemble an offline project following [offline video projects](references/offline-projects.md): layout, the render runner and camera hooks, audits, pins and receipts.
6. **Review.** Use [reviewing Astrid videos](skills/reviewing-astrid-videos/SKILL.md) and [reviewing mascot continuity](skills/reviewing-mascot-continuity/SKILL.md). Iterate one creator note at a time and record each revision.

## Choose the next workflow

Use a skill waterfall: decide the creative job first, then choose a composition, then a specific performance or authoring task. Load only the relevant lower-level skill and its linked reference. Prefer existing parameterized effects; use a new asset or implementation only when needed. All skills inherit the visual identity and the native evidence rules above.

- Structuring an explainer or scoring a script: [Explaining with Astrid](skills/explaining-with-astrid/SKILL.md).
- Directing a video or revising a sequence: [Directing Astrid videos](skills/directing-astrid-videos/SKILL.md).
- Authoring timed destinations with existing layouts, behaviours and accents: [Choreographing Astrid compositions](skills/choreographing-astrid-compositions/SKILL.md).
- Linking related beats through camera and performer continuity: [Choreographing continuous sequences](skills/choreographing-continuous-sequences/SKILL.md).
- Recording the real editor, chat and playback as footage: [Demonstrating Astrid App](skills/demonstrating-astrid-app/SKILL.md).
- Showing real agent activity and its evolving outputs: [Showing agent work](skills/showing-agent-work/SKILL.md).
- Adding a purposeful mascot appearance: [Performing with Astrid’s mink](skills/performing-with-astrid-mink/SKILL.md).
- Animating a selected mascot performance: [Animating Astrid’s Mink](skills/animating-astrid-mink/SKILL.md).
- Character entry, occlusion and avatar handoffs: [UI character transitions](skills/ui-character-transitions/SKILL.md) (technical contract: [UI character entry](references/ui-character-entry.md)).
- Frame-level character continuity review: [Reviewing mascot continuity](skills/reviewing-mascot-continuity/SKILL.md).
- A missing mascot gesture, after checking existing cues: [Creating mink animations](skills/creating-mink-animations/SKILL.md).
- Building or refining a reusable effect: [Designing Astrid effects](skills/designing-astrid-effects/SKILL.md).
- Reviewing a rough cut, effect or finished edit: [Reviewing Astrid videos](skills/reviewing-astrid-videos/SKILL.md).

Use [composition recipes](references/composition-recipes.md) to pick layouts and the [effect catalogue](references/effect-catalogue.md) for actual parameters and admission. Prefer composing existing elements over writing another effect. Read the [mink reference](references/mink-character.md) before any mascot use. This pack currently declares `pixel-card-shuffle`, `pixel-arm-display`, `chapter-card`, `pixel-network`, `living-composition`, `timeline-assembly`, and `timeline-player-visualizer`, `mink-performer`, `agent-at-work`, and `continuous-sequence`; other recipes are design targets, not installed effects.

For an edit explanation, choose [timeline assembly or player visualization](references/timeline-visualizers.md): moving source cards settle into their true time ranges, or synchronized actual video outputs play above their component tracks.

Use the specialized skills above for creative choices; the [Agent at Work](references/agent-at-work.md) and [Mink Performer](references/mink-performance.md) references own the parameter and asset contracts. They are not parallel authoring systems.

## Native usage

Read [native integration](references/native-integration.md) before the first use. Prefer the dedicated admitted `astrid_video` collection and exact native element refs; use top-level scalar settings for routine creative changes. Resolve actual project media through the host, not source copies. The proposed generic media-slot projection is a required host feature, not available by virtue of this pack alone.

## Normal loop

1. Understand the material and creative intent; choose the narrative beats and a static composition that makes each beat clear.
2. Select a restrained palette and type hierarchy. Animate the change, not the entire canvas; preserve the fidelity of media, interface and main copy.
3. Create a low-fidelity edit, get feedback, then refine real shots and motions. Use deterministic clip-relative settings, actual admitted element refs, and Astrid's supported timeline/media tools.
4. Review the settled and transitional frames, sound, small-screen readability and export. Only claim saved edits, admission or render results when the actual host confirms them.

For a chat reply that reveals agent capabilities without leaving the conversation, use [Agent reply reveal](references/agent-reply-reveal.md) (authoring recipe for Living Composition).

For offline cross-engine choreography and nested replies, read [Shared scene foundation](references/scene-boundaries.md). Author named scene dependencies and entry transfers, then use the common `preview/render_project.py` runner. Preserve media identities and clocks; never reconstruct a previous timeline as artwork or crop a composite frame into moving objects. The existing native schemas are unchanged.

For translucent quadtree clusters and independently drifting background squares in offline projects, see [Independent drift](references/independent-drift.md). Select it through the project manifest instead of modifying the scene choreography.
