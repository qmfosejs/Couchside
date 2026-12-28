# Couchside: working rules

## New UI or theme work
1. Plan first, with the Frontend Design skill: palette, typography and motion layers.
2. Before calling any image-generation tool (fal or another), show the list of proposed pictures and an estimate of what they cost. Wait for a yes. Looking up models and prices is fine; generating is not.
3. Save generated pictures under `ui/assets/themes/<theme-name>/` (the app only serves files inside `ui/`) and animate them in code. Do not draw illustrations in CSS or SVG.

## Always
- No real people's faces and no famous characters.
- Keys and tokens never go into code, logs or this repository.
- Every version gets release notes, in `RELEASE_NOTES.md`.
