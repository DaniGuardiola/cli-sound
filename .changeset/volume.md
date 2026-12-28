---
"cli-sound": major
---

The volume is now the same in every audio player that supports it: 0.5 is half as loud as 1. If you set one, you will hear a difference with some of them. `afplay`, which comes with macOS, and `mpg123` ignored it and played at full volume. `mpv` was too quiet: 0.5 sounded like 0.125. `mplayer` could change the volume of the whole system. If you added a volume yourself with `arguments`, use `volume` instead.
