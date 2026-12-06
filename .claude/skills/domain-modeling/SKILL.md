---
name: domain-modeling
description: Build and sharpen TrainWise's domain language in GLOSSARY.md by challenging terms, inventing edge-case scenarios and checking the code, then writing each term down the moment it is settled. Use when naming a domain concept, when a word in a conversation, PRODUCT.md or the code is vague or used two ways, or when editing GLOSSARY.md. Not for only reading the glossary to use its words.
---

# Domain modeling

TrainWise's words should mean one thing each, in a conversation, in `PRODUCT.md` and in the code.
If "workout" means a planned session in one file and a recorded activity in another, a person reading either gets the wrong answer.
This skill settles those words with Erik and records them in [`GLOSSARY.md`](../../../GLOSSARY.md) at the repository root.

Adapted from Matt Pocock's [domain-modeling skill](https://github.com/mattpocock/skills/tree/main/skills/engineering/domain-modeling), MIT licensed.
Its decision records are left out: here the reason for a choice lives in a comment, a README or the pull request, as [`AGENTS.md`](../../../AGENTS.md) says.

## During the session

- **Challenge against the glossary.**
  When a word conflicts with `GLOSSARY.md`, say so at once: "The glossary defines an Activity as a recorded session, but you mean a planned one. Which is it?"
- **Sharpen fuzzy words.**
  When a word is vague or used two ways, propose one precise term: "Do you mean the whole Season Plan, or just this Week?"
- **Test with concrete scenarios.**
  Invent a specific case that forces a boundary, such as "Erik rides 40 km on a day with a planned 10 km run: is that a missed Workout, a replaced one, or neither?"
- **Check the code and the brief.**
  When Erik says how something works, check whether `PRODUCT.md` and the code agree, and raise any contradiction rather than picking a side.
- **Ask through the question prompt, one decision per question,** with your recommended term first.
- **Write for a person, not an agent.**
  Anyone should understand an entry without having read the code or this conversation, so spell out abbreviations and keep each definition in everyday words.

## Writing GLOSSARY.md

Write a term the moment it is settled, not in a batch at the end.
Create `GLOSSARY.md` when the first term is settled.

```markdown
# TrainWise

The language of TrainWise, a personal multi-sport endurance training coach.

## Planning

**Workout**:
A session the **Athlete** is meant to do, with its structure and targets.
_Avoid_: session, training

**Activity**:
A session the **Athlete** actually did, as recorded by a device and imported from a provider.
_Avoid_: workout, ride, run
```

- **Be opinionated.** Pick one word per concept and list the others under `_Avoid_`.
- **Define what it is, not what it does,** in one or two sentences.
- **Bold another glossary term** inside a definition, and let the sentence say how the two relate.
- **Only TrainWise's own concepts.** No general programming terms, and no implementation details: no tables, endpoints or libraries.
- **Group terms under subheadings** once clusters appear.

Start with one glossary at the root.
Split it into one per area, with a `GLOSSARY-MAP.md` at the root, only once the same word needs different meanings in different areas.
