# cli-sound

## 2.0.0

### Major Changes

- The package is now ESM only, and needs Node.js 22.12 or later. `require("cli-sound")` still works there. TypeScript projects that compile to CommonJS need `"module": "nodenext"`. On older versions of Node.js, stay on 1.x.
- The volume is now the same in every audio player that supports it: 0.5 is half as loud as 1. If you set one, you will hear a difference with some of them. `afplay`, which comes with macOS, and `mpg123` ignored it and played at full volume. `mpv` was too quiet: 0.5 sounded like 0.125. `mplayer` could change the volume of the whole system.
  
  If you added a volume yourself with `arguments`, use `volume` instead. If you have your own command or `volume` transformer for `mpg123` or `mpv`, check it: `mpg123` now gets a number from 0 to 32768 (for `-f`), and `mpv` gets 79 for 0.5.
- Choose an audio player that can play the file. Before, the first one that was installed got every file, so with `mpg123` installed, WAV files were silent. If none of them can play a file or URL, `play()` and `createPlayCommand()` throw an error that says so. With your own `commands`, the first one that is installed still gets every file.
- With the built-in commands, `play()` now rejects when the file does not exist. `ffplay` and `mplayer` do not report it, so it looked like the sound had played. `data:` URLs are read as file names, so they do not work anymore.
- Fix `argumentValueTransformers`. The ones passed to `new Player()` ran three times, and the ones passed to `play()` and `createPlayCommand()` were ignored. Now each one runs once: first the ones in `all`, then the ones of the audio player. In both groups, the order is built-in, `new Player()`, `play()`. If you changed yours to make up for this, change them back. `volume` transformers always receive a number, also when no volume was set.
- A `volume` that is not a finite number, such as `NaN`, throws an error. So do transformers that return an empty path or a negative volume.
- All the `commands` are checked when the player is created. Shell syntax in any of them throws, also in the ones that are not installed. `createPlayCommand()` returns the full path of the program.
- Audio players are only searched in the `PATH`, and no longer in the current folder on Windows, or with an empty entry in the `PATH`. To use a program that is not in the `PATH`, write its path in `commands`, for example `./my-player.exe %filepath%`.
- In the `cli-sound` command, wrong arguments are explained instead of failing with a stack trace. More than one file, an unknown option, a negative volume or one that is not a number are now errors. For a file name that starts with `-`, write `./` before it.

### Minor Changes

- In the `cli-sound` command, options can go before or after the file, and URLs work. They were read as local paths before.
- `play()` and `createPlayCommand()` accept `file://` URLs with every audio player, for example from `import.meta.resolve("./done.wav")`.
- Add the `signal` option to `play()`, to stop a sound with an `AbortController`.
- Export the types `PlayResult`, `ArgumentValueTransformers` and `ArgumentValueTransformersMap`.

### Patch Changes

- Fix file names with a colon, such as `12:30.wav`, which FFmpeg reads as URLs.
- Fix long sounds stopping in the middle with audio players that print their progress, once they had printed 1 MB.
- Find audio players without starting a shell for each one. On Windows, `.bat` and `.cmd` files are skipped instead of failing. The package has no dependencies now.
- Do not open a console window on Windows when the app does not have one.
- Fix `commands` where the path of the program has spaces. It now works in quotes, like the other arguments.

## 1.1.5

### Patch Changes

- **Security:** finish the fix of 1.1.4 for people who play sounds with SoX (`play`). SoX expands wildcards and downloads URLs through a shell by itself. If someone could choose the name of the sound and also create other files, `play()` and `createPlayCommand()` could still run a command. What changes, only with SoX:

  - URLs throw an error. To play them, install another player, such as `mpv`, or download them first.
  - Names with `*`, `?`, `[`, `{` or a leading `~` play the file with exactly that name. Before, `sound[1].wav` could play `sound1.wav`. Patterns can't play several files anymore, and `~/` is not your home folder.
  - SoX gets those characters escaped with a backslash, and relative paths with `./` in front. You can see this in `createPlayCommand()` and in SoX's messages. If you escaped the names yourself, stop doing it.
  - If you pass `--no-glob` to SoX in `arguments` or in `SOX_OPTS`, remove it. It's not needed anymore, and names with those characters fail with it. In your own command, it must be right before `%filepath%`. With a shell: `sh -c 'play "$@"' sh --no-glob %filepath%`.
  - All of this also applies to your own command if it contains the word `play` or `sox`, even if it starts another program.
  - On Windows, only paths with ASCII characters can be played. Short names like `SOUND~1.WAV` and drives without a slash (`D:sound.wav`) throw an error.

## 1.1.4

### Patch Changes

- **Security:** fix a command injection through the file path passed to `play()` and `createPlayCommand()`. Every earlier version is affected, on all platforms. Reported by João Pereira.

  Players now start directly instead of through a shell, so a file name can't run commands or add options to the player. Names with spaces, quotes or a leading `-` now play correctly. What changes for you:

  - Paths are no longer expanded: `~`, variables and wildcards in them are taken literally, and quotes you added to support spaces must be removed.
  - Paths that are not strings throw a `TypeError`.
  - Commands and `arguments` can still use quotes, but other shell syntax (pipes, redirections, variables, `*` and `?`, comments) throws an error. If you need it, run the shell explicitly and pass the path as an argument: `sh -c 'my-player "$1" | tee log' sh %filepath%`.
  - A `filepath` transformer can only change the path, not add arguments. Use the `arguments` option for that.
  - In PowerShell code, the path must be written as `'%filepath%'`, with the single quotes.
  - SoX (`play`) can't play `.m3u` and `.pls` playlists anymore, because it runs commands found in them. Other players still can.
  - On Windows, players must be `.exe` or `.com` programs. `.bat` and `.cmd` files can't be started safely.
  - `createPlayCommand()` returns a command that is quoted for `sh`, or for `cmd.exe` on Windows. It is not safe to run in PowerShell. `play()` doesn't call it anymore, which matters only if you override it in a subclass.

## 1.1.3

### Patch Changes

- a41a2b9: Fix package description lol.

## 1.1.2

### Patch Changes

- ada7c2b: Fix useless log in binary

## 1.1.1

### Patch Changes

- 6829407: Fix binary missing node shebang

## 1.1.0

### Minor Changes

- 6c2cba0: Added `cli-sound` binary to execute it from the terminal.

## 1.0.0

### Major Changes

- 6b0025c: Initial release
