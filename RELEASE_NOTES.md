Couchside 1.58.9

Improved
- Casting
  - Every TV with Google Cast inside, whatever the make, now gets the video as it is, up to 4K. Before, only a few makes did, and for all others this PC converted the whole video while you watched
  - Picks the kind of 4K that nearly every TV can show, and only converts when a TV turns out not to play it
  - A movie starts sooner: it no longer waits long for its subtitles

Fix
- Casting
  - Buffering: the subtitles of a long movie are read slowly in the background, stop while the TV is loading, and end when you change versions or stop casting
  - The TV gets the sound and the subtitles you have on, also when you chose them by hand
  - The TV is no longer started again every minute for the next part of the subtitles
- Subtitles
  - Never two sets on top of each other: a converted video could turn on its own while others were showing
