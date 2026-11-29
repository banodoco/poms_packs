---
name: ui-character-transitions
description: Choreograph a performer entering, leaving, peeking through or interacting with a UI surface using continuous movement, occlusion and matching representation handoffs.
---

# UI character transitions

Treat panels as real stage objects. Use with [animating Astrid's Mink](../animating-astrid-mink/SKILL.md) and [choreographing continuous sequences](../choreographing-continuous-sequences/SKILL.md).

1. Establish the destination and its empty opening before contact. The opening belongs to the actual panel, not a floating ring. Derive its anchor and mask from the resolved panel geometry and keep both attached as the camera moves.
2. Choose an approach direction and target a named entry edge and head anchor. For entry from the left, run right and use a small hop into the aperture. Plot the head path in world coordinates; it should reach the target without overshoot or last-frame relocation.
3. If the destination is smaller, calibrate head proportions and smoothly reduce scale during the approach, retaining the approved sprite and grounded run. Do not use a second independent scale snap at the landing.
4. Layer one actor behind the foreground surface when it intersects the entry edge. Cut a genuine aperture through the occluder so the actor remains visible through it. A visible tail or paw can briefly remain outside; prefer the same actor's silhouette to a detached decorative crop.
5. Resolve into a matching head/avatar at the same position, orientation and scale as the visible entering head. The last moving frame and first settled frame must match in position and timing. No empty frame between them. Use a short settle and then hold; no automatic jump-out unless authored.
6. Inspect before, during and after contact in actual frames and moving playback. Confirm the panel and avatar stay attached through downstream camera motion.

Use ordinary layer/anchor cues where sufficient. Add generic mask, target and arrival behavior to existing pack mechanisms when needed; keep exact scene timing in the project. Offline project adapters (including Minkhole v33) are exploratory implementations, not native qualification.
