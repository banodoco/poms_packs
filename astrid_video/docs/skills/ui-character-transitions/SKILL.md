---
name: ui-character-transitions
description: Choreograph a performer entering, leaving, peeking through or interacting with a UI surface using continuous movement, occlusion and matching representation handoffs.
---

# UI character transitions

Treat panels as real stage objects. Use with [animating Astrid's Mink](../animating-astrid-mink/SKILL.md) and [choreographing continuous sequences](../choreographing-continuous-sequences/SKILL.md).

1. Establish the destination and its empty opening before contact. The opening belongs to the actual panel, not a floating ring. Derive its anchor and mask from the resolved panel geometry and keep both attached as the camera moves.
2. Choose an approach direction and target a named entry edge and head anchor. For entry from the left, run right and use a small hop into the aperture. Plot the head path in world coordinates; it should reach the target without overshoot or last-frame relocation.
3. If the destination is smaller, calibrate head proportions and smoothly reduce scale during the approach, retaining the approved sprite and grounded run. This deliberate perspective/representation change is the exception to the constant run scale in [performing with Astrid's Mink](../performing-with-astrid-mink/SKILL.md); start it at take-off, not on the ground. Do not use a second independent scale snap at the landing.
4. Layer one actor behind the foreground surface when it intersects the entry edge. Cut a genuine aperture through the occluder so the actor remains visible through it. The body may show outside the panel only while it is still entering; once settled, contain the resident to the panel (`ui_character_entry.contain`) so only the opening shows it. Creator review found a tail left peeking past the edge reads as unintentional. This is different from a deliberate `peek` cue (the performer emerging from behind a panel to look out), which is a gesture with its own timing, not a resting state. Never use a detached decorative crop.
5. Resolve into a matching head/avatar at the same position, orientation and scale as the visible entering head. Prefer keeping the *same actor* resident behind the panel (head in the opening, body contained and hidden) over swapping to a cropped head: then the moving and settled frames are the same pixels. The last moving frame and first settled frame must match in position and timing. No empty frame between them. Use the approved settle frames, pinned at the head landmark, then hold; no automatic jump-out unless authored.
6. Inspect before, during and after contact in actual frames and moving playback. Confirm the panel and avatar stay attached through downstream camera motion.

For offline renders use the [UI character entry](../../references/ui-character-entry.md) primitives (aperture from panel geometry, real occluder hole, landmark placement, monotone arrival path, continuity audit) instead of writing a one-off adapter. Use ordinary layer/anchor cues where sufficient; extend those primitives rather than proliferating project copies. Keep exact scene timing, keys and scale in the project. Offline renders are review candidates, not native qualification.
