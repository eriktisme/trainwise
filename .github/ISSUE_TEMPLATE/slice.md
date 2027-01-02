---
name: Slice
about: One piece of work, new or an improvement, built in one branch and one pull request
labels: []
---

<!--
One issue, one branch, one pull request. An agent builds this from the issue alone, so everything it needs is here or can be opened from the repo.
Write for someone reading it for the first time, in plain paragraphs: GitHub shows every line break. Use GLOSSARY.md's words, explain a term before using it, and use a plain hyphen, never an em dash.
Labels: lane: app, lane: backend or both; design when a design must still be chosen; foundation when the athlete sees nothing. Add the stage's milestone if it belongs to one.
Set what it waits on with GitHub's blocked-by relationship, and name it in one line under Before you start, since `gh issue view` does not show the relationship.
Leave out a section that does not apply; never leave one empty.
-->

## What the athlete gets

<!-- One or two sentences, from the athlete's side: what they can now do or see. If nothing is visible yet, say so, and say what it makes possible. -->

## Why now

<!-- What the athlete lacks today, and what this unblocks. Name the stage only if it belongs to one. -->

## What it includes

<!--
Settled decisions first, each with its reason, then a short list of the parts.
For a screen: the chosen design state by state (nothing yet, loading, offline, a failed sync), with example wording. Never link, name or point to a private design canvas.
If no design is chosen yet, say so, add the design label, and list what the design pass must settle.
-->

## Not included

<!-- What a reader might expect here but belongs elsewhere, and where. -->

## Done when

<!-- Each line is something an athlete can see or a command can show, and names the test or Maestro flow that proves it. Leave out what AGENTS.md asks of every pull request. Say what only the owner can do, such as a deploy. -->

- [ ]

## Open questions

<!-- Only if any. Each with a recommended default, which stands unless the owner says otherwise. -->

## Before you start

Build this with the `build-pr` skill.

<!-- What it waits on, as "Start after #n". Then what to read first, all of it openable from the repo: the code by file and name, the READMEs, the glossary terms. -->
