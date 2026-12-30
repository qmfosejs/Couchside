# Couchside: working rules

## New UI or theme work
1. Plan first, with the Frontend Design skill: palette, typography and motion layers.
2. Before calling any image-generation tool (fal or another), show the list of proposed pictures and an estimate of what they cost. Wait for a yes. Looking up models and prices is fine; generating is not.
3. Save generated pictures under `ui/assets/themes/<theme-name>/` (the app only serves files inside `ui/`) and animate them in code. Do not draw illustrations in CSS or SVG.

## Always
- **Ad-free, always.** Couchside is an ad-free experience. If anything would let ads through, explain why and get Brandon's yes BEFORE building it, never only a line in the release notes.
- No real people's faces and no famous characters.
- Keys and tokens never go into code, logs or this repository.
- Every version gets release notes, in `RELEASE_NOTES.md`.
  Sorted under these headings, only the ones that apply, in this order: **New** (something that was not there), **Improved** (works or looks better), **Fix** (was broken), **Patch** (security), **Removed**. Under a heading each place is named once, as a title (`- Campsite`), with its changes as indented bullets under it (`  - The moon stays behind the far trees`).

## Workflow & Scope Rules
- **Feed Project Bar:** While Brandon is on his desktop and a project is being worked on, keep the progress bar's status current: at the start, at every new step, when something is needed from him, and when it is done. An update only counts once the status file is on his PC: write it, send it, and copy it there, every time.
- **Active Task Lock:** Work on one task/branch at a time. If Brandon mentions a new feature, tweak, or unrelated bug while a task is active, DO NOT plan or edit code for it. Append a 1-line summary to `IDEAS.md`, reply `"Logged to IDEAS.md — continuing [Current Task]"`, and resume work. Only switch if he explicitly says `"abort current task"` or `"amend current task:"`.
- **Two builds:** Brandon's PC runs only Couchside Dev (`/home/claude/tools/devbuild.py`), the everyday app of his household. Every change goes there first. Friends get the public build from GitHub only after he says yes. The Dev build must never delete or reset saved data.
- **Release Gate:** Before cutting a release, run `npm run test:smoke` (~3 min). Only run the full 40-minute suite when he says `"run full suite"` or before major version bumps.
- **Hardware Touch Check:** If a diff touches audio/Dolby, Chromecast, or file downloads, print `MANUAL_QA.md` at the end of the summary so he remembers to run the living-room check before sharing the build.

## Artwork Pipeline (fal.ai)
- **Never generate cold from text alone:** Always pass 2–3 style anchor images from `art-refs/` into `fal-ai/flux-2/edit` or Nano Banana 3 image-to-image endpoints alongside the rules in `art-style.md`.
- **Contact Sheet First:** Generate 4 variations in parallel and stitch them into a 2x2 grid (`preview-grid.png`) for his approval *before* cutting out, optimizing, or animating any asset.
- **Video in a scene:** always blend it into its object and surroundings with a filter, and show a before and after mock-up for approval before publishing (see `art-style.md`).
