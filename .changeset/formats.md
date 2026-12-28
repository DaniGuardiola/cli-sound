---
"cli-sound": major
---

Choose the audio player for each file. Before, the first one that was installed got every file, so with `mpg123` installed, WAV files were silent. If none of them can play a file or URL, `play()` and `createPlayCommand()` throw an error that says so. Your own `commands` still get every file, in order.
