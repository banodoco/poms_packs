# Mink pose catalog

Generated from `catalog.json` by `tests/packs/astrid_video/tools/mink_catalog.py --write`; edit the JSON, not this file. Visual index: [catalog.png](catalog.png).

Reuse first, then adapt, then generate (see the creating-mink-animations skill).

| id | status | frames | facing | meaning | use | avoid |
| --- | --- | --- | --- | --- | --- | --- |
| `native/run` | native | 11 | right | travel; energy; getting to work | any locomotion across a scene | replacing or retiming the original bytes |
| `native/idle` | native | 1 | right | present, attentive | a planted hold between actions | long holds without purpose |
| `native/wave` | native | 10 | right | hello / goodbye | openings, calls to action, sign-off | mid-explanation |
| `native/settle` | native | 3 | right | landing from a run | after travel, before a planted pose |  |
| `v31/present-idle` | approved | 1 | left | presenting; 'look at this' | beside content being introduced |  |
| `v31/lift` | approved | 7 | left | conjuring / bringing something in | timed just before a card or input appears |  |
| `v31/point-up` | approved | 8 | left | pointing out; 'aha' | play once and hold the last frame on a target or idea | looping the point |
| `v31/run` | approved | 11 | right | travel | editorial cuts; byte-identical to native/run content |  |
| `v31/settle` | approved | 3 | right | landing; tucking into a UI opening | frame 0 stretched landing; frame 1 crouch as the resident avatar pose behind a UI opening (contain it to the panel: no tail past the edge) |  |
| `v35/startle` | candidate | 1 | left | surprise; springing back | arched-back recoil when the problem appears; add a procedural hop (up and back, landing where it started) and the alert pictogram | holding longer than ~0.6 s |
| `v35/panic` | candidate | 1 | left | overwhelmed; cowering | flat low cower with paws over the head while too much is happening; add a 1 px shake, short startle flinches on big moments, and the sweat pictogram | after the turn of the story |
| `v35/thinking` | candidate | 1 | left | considering; 'leave it with me' | the pivot before the solution; enter through v31/settle frame 1 for two frames; add think1-3 one by one | as a generic idle |
| `v35/pictograms` | candidate | 1 |  | accents: alert (!), sweat, think1-3 thought trail | placed from review/mink-performer/v35/registry.json headLandmark + offsetFromHead, at an integer pixel multiple; mirror the x offset with the pose | replacing body language |
| `v23` | historical |  |  | first editorial gesture set | reproducing v23-v25 cuts only |  |
| `v26` | historical |  |  | generated leftward lift | reproducing v26 only |  |

Statuses: **native** — declared asset of an admitted pack effect; safe default; **approved** — creator-reviewed in an editorial cut; reuse freely offline; **candidate** — generated or edited, passed the guide checklist, awaiting creator approval in context; **historical** — kept for reproduction of an old cut; do not use in new work.
