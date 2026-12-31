Couchside 1.57.1

Fix
- Casting
  - When a TV is in the list but does not answer, Couchside now tries every address the TV has, over every connection this PC has, and gives a TV that is waking up more time. Before, it tried one address once
  - When it still cannot connect, the message says what is most likely in the way, such as a VPN

Couchside 1.57

New
- YouTube on a TV
  - The cast button on a YouTube video sends it to your TV without ads: it plays in Couchside, where ads are blocked, and only its picture and sound go to the TV
  - Pause, jump ahead, volume and "Play on this PC" work from Couchside; your PC stays on while it plays
  - It starts with the best picture, full HD, and only goes down when it stutters. You can choose 1080p, 720p or 480p while it plays or in Settings, Watching, and a choice made in the YouTube video itself counts too
- Settings, Controls
  - Every key, with what it does, and a way to change it: pause, jumps, volume, mute, full screen, subtitles, next episode and more
  - The controller buttons for shows, movies and YouTube can be changed too, and the drawing shows your choice
  - The scroll wheel changes the volume and a click on the picture pauses; both can be turned off

Improved
- Casting
  - Every TV with Google Cast inside, whatever the make, now gets the video as it is, up to 4K. Before, only a few makes did, and for all others your PC converted the whole video while you watched
  - It picks the kind of 4K that nearly every TV can show, and only converts when a TV turns out not to play it
  - Couchside remembers which copy played on the TV, and starts with that one the next time
  - A movie starts sooner: it no longer waits long for its subtitles
- YouTube, Twitch and Music
  - Even volume: loud videos and songs are turned down to about the level of your shows and movies. You can turn it off in Settings, Watching
  - One volume for Music and YouTube: what you set last counts on either page
  - When you move a video from Music to the YouTube page, the music controls step aside until you return to Music
- Player
  - The space bar always pauses, also when a button is selected
- Window buttons
  - Minimize, maximize and close have thicker lines and a soft plate behind each one, so they stand out in every theme

Fix
- Music and YouTube
  - Songs and videos that said "This video is unavailable" play again. YouTube turned Couchside away for many songs of the big record labels, and had changed its error screen so Couchside no longer noticed
- Casting
  - "None of the versions worked": the TV now gets the very copy that is playing on your PC, and a copy that does not open is skipped within seconds. Before, it could send the same broken copy again and again
  - Buffering: the subtitles of a long movie are read slowly in the background, stop while the TV is loading, and end when you change versions or stop casting
  - Subtitles that a stream brings along itself now go to the TV too
- Subtitles
  - Copies with subtitles burned into the picture come after the clean ones, so there is no second set on top
  - Never two sets on top of each other: a converted video could turn on its own while others were showing
  - When you cast, the TV gets the sound and the subtitles you have on, also when you chose them by hand; if they are not ready yet, Couchside says so and sends them a moment later
- Picture in picture
  - A YouTube video that is playing goes on playing when you send it to the small window
- Xbox controller
  - The headers in Settings show the highlight when you are on them
  - With Controller Companion or a similar program running, every press counts once, and the pointer is out of sight while you use the controller
