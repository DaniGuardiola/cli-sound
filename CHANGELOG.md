# cli-sound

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
