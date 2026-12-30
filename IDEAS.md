# Ideas

One line each. Nothing here is being worked on until it is picked.

- Group chats, up to 8 people (plan first)
- Spotify playlists (write the plan while Brandon tries security patch 2, then his OK)
- Security patch 2, add-on protection, then patch 3, leak hygiene: approved, full test run for each, released only after Brandon tried them
- Problem report button and going back a version from a report (waits for a GO)
- Very small windows: the profile picture in the top bar gets squeezed in the National park theme
- Settings, Controls: one page for mouse and keyboard, one for the controller. Common hotkeys as a start, and every key can be changed like in a game
- Watch parties: when the host leaves, someone else takes over instead of the party ending
- Even volume: loud YouTube or Twitch after a quiet movie should not jump
- On battery: moving themes rest by themselves
- Tonight's pick: friends vote on 2 to 5 titles in a chat (fits with group chats)
- Listening party: friends hear the same music queue in a music scene
- Friends page: one clear 1-2-3 (share your code, paste a friend's code, start a party) instead of separate boxes, and one short privacy line instead of the ntfy.sh paragraph (the line must stay true: messages leave the PC, but only the friend can read them)
- Chat: a labeled "Watch together" button next to the friend's name, no arrows icon (check first what it does), and less empty space around the message box
- YouTube on the TV without ads: the video plays inside Couchside, where ads are blocked, and its picture and sound go to the TV (the first try used the ad-showing YouTube app on the TV). Needs a test copy on a real Chromecast
- NEXT version: campsite fireflies all year round, still not in rain, snow or strong wind
- National park theme: a painted picture for Idaho, and towns in Idaho get it by themselves (picture list and cost first)
- 29 Dec 12:10 IDEA: dev panel chat that joins Claude and Gemini into one view; two chats behind it, auto copy/paste between them (needs Gemini API key, not a scrape of gemini.google.com; key stays out of code and repo).
- 29 Dec 12:13 IDEA (dev panel relay): cap auto-relays at 3-5 turns or 1 minute, then pause for a Continue click; show token/cost delta on the pause card; never auto-retry 402 or daily-quota 429. Google quota numbers (RPM/TPM/RPD, 10-min spend, per project) not yet verified.
- Gemini API notes (dev panel research, 29 Dec):
  - Docs: `ai.google.dev/gemini-api/docs/api-errors` (and `ai.google.dev/gemini-api/docs/rate-limits` on the same host); `ai.google.dev/gemini-api/terms` is unverified until opened.
  - 402 vs. 429: depleted prepayment credits return HTTP 402 Payment Required (official forum announcement, dated September 2026 by a third-party summary; do not auto-retry 402). Retry transient 429s with backoff, and check live AI Studio quotas rather than paid-tier assumptions.
  - Billing tier: upgrading a project switches it to paid quota rather than stacking on top of free-tier limits.
- YouTube: a small "AI" label on videos made with AI (YouTube's own disclosure read from the video; asked 29 Dec 13:48)
- NEXT, own small fix: minimize, maximize and close buttons are white on white in the National park theme by day; their color must contrast with the themed top bar (check EVERY theme, day and night, light and dark)
- NEXT, same small fix round: when Couchside opens, Firefox (for the YouTube history) opens full screen on top of it; it has to start minimized and Couchside stays in front
- "Because you watched" picks have to make sense: Anthony Bourdain: Parts Unknown led to My Neighbor Totoro. Only show that line when the two titles really have something in common, otherwise another pick or another reason (asked 29 Dec 15:46)
