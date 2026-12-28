---
"cli-sound": major
---

`play()` always rejects when the file does not exist. `ffplay` and `mplayer` do not report it, so it looked like the sound had played. This only checks the built-in commands, because yours could play files that are somewhere else.
