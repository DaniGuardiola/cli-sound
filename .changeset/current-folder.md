---
"cli-sound": major
---

Audio players are only searched in the `PATH`, and no longer in the current folder on Windows, or with an empty entry in the `PATH`. To use a program that is not in the `PATH`, write its path in `commands`, for example `.\\my-player.exe %filepath%`.
