---
"cli-sound": major
---

With the built-in commands, `play()` now rejects when the file does not exist. `ffplay` and `mplayer` do not report it, so it looked like the sound had played. `data:` URLs are read as file names, so they do not work anymore.
