---
"cli-sound": major
---

Choose an audio player that can play the file. Before, the first one that was installed got every file, so with `mpg123` installed, WAV files were silent. If none of them can play a file or URL, `play()` and `createPlayCommand()` throw an error that says so. With your own `commands`, the first one that is installed still gets every file.
