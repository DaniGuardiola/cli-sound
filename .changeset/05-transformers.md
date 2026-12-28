---
"cli-sound": major
---

Fix `argumentValueTransformers`. The ones passed to `new Player()` ran three times, and the ones passed to `play()` and `createPlayCommand()` were ignored. Now each one runs once: first the ones in `all`, then the ones of the audio player. In both groups, the order is built-in, `new Player()`, `play()`. If you changed yours to make up for this, change them back. `volume` transformers always receive a number, also when no volume was set.
