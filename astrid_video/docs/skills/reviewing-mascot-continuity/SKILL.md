---
name: reviewing-mascot-continuity
description: Inspect an actual rendered mascot performance for direction, identity, anatomical scale, frame-to-frame continuity, occlusion and arrival correctness.
---

# Reviewing mascot continuity

Use [reviewing Astrid videos](../reviewing-astrid-videos/SKILL.md) for overall editorial review. This narrower pass checks character motion.

- Review the rendered video at normal speed and slow motion, then inspect every frame around a change of action or depth. Include first/last, peak, run, landing, contact, held pose and next cut.
- Confirm actual face and paw direction and the original approved run bytes. Compare head and body landmarks at the same intended scale; check the foot anchor and every intermediate settle frame for size pumping.
- Run the `audit_arrival` check from [UI character entry](../../references/ui-character-entry.md) for overshoot, empty-aperture frames, held drift and handoff jump; it supplements, never replaces, looking at the frames.
- Inspect target visibility and actor motion together. Follow the actual head anchor rather than the sprite cell center. Ensure the slot and actor share a coordinate system; no overshoot, teleport, premature hiding, empty gap or detached tail.
- Check occlusion visually. The actor may disappear behind an opaque plane but should remain visible through a real opening; avoid duplicate heads and unrelated icon swaps. Hold the final avatar in the panel through later movement.
- Verify unrelated content, timing and audio remain unchanged. Record exact sprite/renderer/manifest hashes and test results. Separate observed frame checks, human taste review, deterministic reproduction and native export evidence. A static contact sheet or source assertions alone do not establish organic movement.
- Route anatomy to [creating Mink animations](../creating-mink-animations/SKILL.md), staging to [performing with Astrid's Mink](../performing-with-astrid-mink/SKILL.md), motion to [animating Astrid's Mink](../animating-astrid-mink/SKILL.md), and aperture/contact problems to [UI character transitions](../ui-character-transitions/SKILL.md).
