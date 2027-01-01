Couchside 1.63.2

Fix
- Player
  - A notice from an add-on, such as "Torrent is being downloaded to debrid", no longer plays as if it were the movie. Couchside goes on to the next copy, and after two of them it stops and says that TorBox is still downloading
  - When TorBox reached its limit, or does not accept your key or plan, it says so

Couchside 1.63.1

Fix
- Player
  - Couchside no longer opens copies that TorBox would have to download first, unless you pick one. Each try started a download there, and a few of those filled it up until it stopped answering. When nothing is ready yet, it says so
  - Files that lie in your TorBox play when you open them. Before, it said that you have no add-on that plays videos
  - When your add-ons do not know a title, it says that instead of asking for Comet
- Search
  - The file names of what lies in your TorBox no longer show up between the shows and movies

Couchside 1.63

New
- Xbox controller
  - Press in the left stick to go straight to whatever is playing: the controls while you cast, the small window, or the music player at the bottom. Press it again in the small window or the music player to go back to where you were
- Casting
  - Leaving the controls while the TV plays now says so, with a button that brings them back. Before, a movie's own page could cover the only way back

Improved
- Player
  - Shows and movies start sooner. The next best copies are opened alongside the first one, so a copy that stays silent, or that has to be converted first, no longer holds everything up. The sharpest still goes first
  - Links from services such as TorBox are asked for the file once instead of again and again, and an address that stops working is replaced by a new one
  - Couchside remembers which copy played on this PC and starts with it the next time, when it is just as sharp
- Casting
  - The TV starts sooner for the same reasons, and copies that play on your PC no longer fail to open for the TV
- Keyboard on the screen
  - Going past an edge comes out on the other side, in every direction: right of P is Q
  - LB is Shift. X still deletes, Y adds a space and Menu is done, and the line under the keys now says so

Fix
- Settings, Look
  - The Twitch and Music tabs can be turned off. The choice was not kept, so the tab stayed and the button got stuck
- Xbox controller
  - The buttons no longer start or skip music in Spotify while you use Couchside
  - The highlight no longer goes missing until Couchside is closed: the next press brings it back
  - If Couchside wrongly thinks it is behind another window, it notices by itself and listens to the controller again
  - The notes of an update can be read with the controller, and their box is bigger
  - A stick that is pushed only a little no longer moves the pointer of Controller Companion over Couchside
- YouTube videos
  - With the controller, B in the comments goes back to the video. One press could count twice, and the second one sent the video to the small window
- Player and YouTube
  - The mouse pointer goes away while you watch, also when something keeps nudging it a little

Couchside 1.60

New
- Music, Spotify
  - Your Spotify playlists and Liked Songs, on the "Your music" page. Choose which ones show, and songs you add in Spotify appear by themselves
  - Play a playlist from the start, from any song, or shuffled. The songs play from YouTube, without ads
  - Three steps to connect in Settings, Spotify, once for each profile, with your own Spotify account. Spotify asks for Premium for this
  - Couchside only reads your playlists and never changes anything on Spotify. The sign-in is locked to your PC by Windows and is never part of a backup
- Shows and movies from another country
  - A switch on the title's own page: its own voices with English subtitles, or English voices. Couchside remembers it for that title, and it goes along to the TV
  - Anime has a choice of its own in Settings, Watching
- YouTube
  - Hide a whole channel: nothing from it shows up in rows, in search or in Continue watching. Dislike one of its videos and choose Hide in the message, open the channel and choose Hide this channel, or hold LT on a video with the controller
  - Hid one by accident? A card with an Undo button stays in its place. Hidden channels are also listed in Settings, YouTube
- Small window
  - Use it with the controller: press in the left stick to hop to it. A pauses and plays, left and right skip 10 seconds, Y makes it big again, X closes it and B takes you back to the menus
- Settings, Controls
  - "Full screen with the controller": Couchside fills the screen as soon as you use the controller. Made for people with Controller Companion or a similar program
  - How Couchside and Controller Companion share the controller, and how to get your mouse back

Improved
- Player
  - A copy that does not answer within 15 seconds makes room for the next one, when there is one. Before, it could take 40 seconds
  - Couchside keeps a small log on your PC of how long each step of a start takes. It stays there, and no links, titles or sign-ins are in it

Fix
- Music
  - With the controller, the highlight stays visible while a song plays. Each new song took it away, so it looked as if nothing could be selected
  - Moving down goes through the whole list, row by row. The player bar at the bottom comes after the last row instead of catching you on the way
- YouTube
  - A video you disliked no longer comes back in any row. Taking the dislike off brings it back
  - Couchside remembers 1,500 likes and dislikes. It was 500, and older ones were forgotten
- Xbox controller
  - A stick that rests a little off the middle no longer takes the mouse away

Patch
- Add-ons
  - Links with your own settings in them, such as a TorBox key, are locked with Windows in every file Couchside keeps, also in the copies it makes before an update
  - Nothing changes in how add-ons work, and going back to the version before still works for 30 days
- Problem reports
  - Reports, logs and error messages all go through one cleaner that takes out links, keys and folders. Messages, friend codes and invites are never touched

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
