---
name: explaining-with-astrid
description: Structure any Astrid explainer or demo as a magic trick the viewer watches rather than is told about. Use before writing a script or shot map, and to score an existing script.
---

# Explaining like a magic trick

**Show, don't tell.** The viewer should understand the video with the narration muted. Narration adds intent, voice and jokes. It never labels what is already on screen, and it never makes a claim the screen can't back up.

A magic trick is the right shape because it does the two things an explainer needs. It makes the viewer *believe* something ordinary, then makes them *watch* it become extraordinary. The classic structure has three acts (Pledge, Turn, Prestige). We use five beats, because unlike a magician we must also show the method: the method is the product.

## The five beats

| # | Beat | Job | The viewer thinks | Typical length |
|---|---|---|---|---|
| 1 | **Pledge** | Show something ordinary and recognisable, untouched, long enough to remember it. | "I know this." | 3–6 s |
| 2 | **Stakes** | Show why changing it is hard: the real mess, cost or skill normally required. This is the magician's "examine the deck": prove there's no shortcut. | "That would take ages." | 5–10 s |
| 3 | **Turn** | The impossible happens on screen with an absurdly small input. One instruction and one visible response. | "Wait, what?" | 5–15 s |
| 4 | **Method** | Show how, as a chain of small payoffs rather than a lecture. Use real intermediate evidence: inputs → work → outputs, with one feedback loop that visibly changes one thing. | "Oh, that's how. And I could steer it." | most of the runtime |
| 5 | **Prestige** | Return the pledged object, transformed, uninterrupted. Only then name the concept, in at most a few sentences, and finish with the invitation. | "I want that." | result + ≤ 15 s of tell |

Rules that make the trick work:

- **Pledge = object + promise.** Let the original register. A short teaser of what will change is welcome, because it is the magician announcing the effect and it gives the Prestige something to pay off. What it must not do is play the finished result in full or use the strongest payoff.
- **Promise the effect, hold back the result.** Fragments up front; the complete transformed thing only at the Prestige.
- **Smallest possible input at the Turn.** The contrast between the stakes and the instruction *is* the joke and the point. Don't explain the system at the Turn; explanation there kills the surprise.
- **Concepts after the payoff.** Product names, architecture, platforms and packs belong after the Prestige. Before it, show only what the viewer needs to follow the action.
- **One thread object.** Carry one recognisable object through all five beats (a clip, a line of dialogue, a character) so the Prestige reads as "the same thing, changed." Running gags and callbacks are thread objects.
- **Conviction needs real evidence.** If the viewer suspects a mock, the trick dies. Label illustrations as illustrations, and replace them before publishing.
- **The mascot is the assistant, not the magician.** The Mink can carry the thread object, embody the agent or cause a visible action. He never stands in for evidence, and never upstages the reveal.

## Show-don't-tell checks (run on every script)

1. **Mute test.** Describe the video beat by beat using only the visuals. Any beat the viewer can't follow needs a visual, not more words.
2. **Label test.** For each narration line, is it naming something already on screen ("some need inpainting" over an "Inpainting" card)? Cut it, or replace it with intent or a reaction.
3. **Evidence test.** Every factual claim needs on-screen evidence within about a second. Otherwise cut the claim or mark it as a placeholder.
4. **Spoiler test.** A teaser of the effect in the Pledge is fine. Does anything before the Prestige play the finished result in full, or give away its strongest moment?
5. **Concept-timing test.** Does any product/architecture explanation happen before the Prestige? Move it after, or show it as action.
6. **One-sentence test.** Can the effect be stated in one sentence a non-user would repeat? ("He rewrote a Matrix scene just by chatting with an agent.")

## Scoring a script

For each beat score: **Present** (0–2), **Shown not told** (0–2), **Real evidence** (0–2). Note the timecode of each beat and the seconds of pure narration with no supporting picture. Fix the lowest-scoring beat first; it is usually Stakes (told instead of shown) or Turn (over-explained).

## Worked example: Into the Minkhole

| Beat | What the viewer sees |
|---|---|
| **Pledge** | The untouched Matrix clip, then a teaser of five changes landing on the narration's "change … everything". |
| **Stakes** | Mink summons real ComfyUI workflows until they bury the clip; a frantic edit timeline follows. Uses `overwhelm.PileOn`, `TimelineFrenzy` and `workflow_graph`. |
| **Turn** | "Can you make it better?" Mink leaps into the chat avatar and clicks into the Astrid icon. Under one spoken line the capabilities appear, then "Sure." |
| **Method** | Mink runs into the agent terminal and disappears into the work: rough cut, workflow dispatch, assembly and one visible feedback loop. |
| **Prestige** | The finished film, then a short close. |

The project scripts are in `astrid-marketing/projects/into-the-minkhole/v17`.

## Routing

Write the five-beat outline here, then hand it to [Directing Astrid videos](../directing-astrid-videos/SKILL.md) for the shot map. Use [Showing agent work](../showing-agent-work/SKILL.md) and [Demonstrating Astrid App](../demonstrating-astrid-app/SKILL.md) for Method evidence. Use [Performing with Astrid's Mink](../performing-with-astrid-mink/SKILL.md) only where he serves the thread. Use [Reviewing Astrid videos](../reviewing-astrid-videos/SKILL.md) to re-run the checks on the actual cut. Keep project scripts and their scores in the project repository, not in this pack.
