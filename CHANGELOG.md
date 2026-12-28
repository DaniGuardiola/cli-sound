# cli-sound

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
