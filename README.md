<p align="center">
  <img alt="The cli-sound logo" src="https://github.com/DaniGuardiola/cli-sound/raw/main/logo.png">
</p>

Play sounds from Node.js and the terminal.

```ts
import { Player } from "cli-sound";

const player = new Player();
await player.play("done.wav");
```

There is nothing to compile or download: it uses an audio player that is already on the computer, such as `afplay` on macOS, `ffplay`, `mpv` or PowerShell. They run in the background, without a window.

## Install

```sh
npm install cli-sound
```

It needs Node.js 22.12 or later.

You can also use it as a command, without installing it:

```sh
npx cli-sound done.wav
npx cli-sound --volume 0.5 done.wav
```

## Usage

```ts
const player = new Player({ volume: 0.5 });
await player.play("done.wav");
await player.play("https://example.com/done.mp3", { volume: 0.8 });
```

`new Player()` finds the first [audio player](#audio-players) that is installed, so create it once and reuse it. It accepts these options:

| Option                      |                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `volume`                    | 0 is silent and 1, the default, is the original volume. Some players can go higher, and some ignore it. |
| `commands`                  | The [commands](#your-own-commands) to use instead of the built-in ones.                                 |
| `extendCommands`            | A function that receives the built-in commands and returns the ones to use.                             |
| `arguments`                 | [Extra arguments](#extra-arguments) for each audio player.                                              |
| `argumentValueTransformers` | Functions that [change the path or the volume](#change-the-path-or-the-volume) for each audio player.   |

`play()` returns a promise that resolves when the sound ends, with what the audio player printed (`stdout` and `stderr`). It accepts `volume`, `arguments`, `argumentValueTransformers` and `signal`.

### Stop a sound

```ts
const controller = new AbortController();
setTimeout(() => controller.abort(), 1000);

await player.play("music.mp3", { signal: controller.signal });
```

When it's stopped, `play()` rejects with an `AbortError`.

### If it can't play

`new Player()` throws if no audio player is installed, and `play()` rejects if the audio player fails, for example because the file doesn't exist. For a sound that is only a nice extra, ignore both:

```ts
async function ding() {
  try {
    await new Player().play("ding.wav");
  } catch {
    // no sound, no problem
  }
}
```

## Audio players

The first one of this list that is installed is used:

| Name             | Usually on          | Volume | Tested | Notes                                                 |
| ---------------- | ------------------- | ------ | ------ | ----------------------------------------------------- |
| `ffplay`         | any, with FFmpeg    | ✓      | ✓      |                                                       |
| `mpv`            | any                 | ✓      | ✓      |                                                       |
| `mpg123`         | any                 | ✓      | ✓      | MP3 only                                              |
| `mpg321`         | Linux, macOS        | ✓      | ✓      | MP3 only                                              |
| `mplayer`        | any                 | ✓      | ✓      |                                                       |
| `afplay`         | macOS, always       | ✓      | ✓      |                                                       |
| `play`           | Linux, macOS (SoX)  | ✓      |        | No playlists, because SoX runs commands found in them |
| `omxplayer`      | old Raspberry Pi OS |        |        |                                                       |
| `aplay`          | Linux, with ALSA    |        |        | WAV only                                              |
| `cmdmp3`         | Windows             |        |        | MP3 only                                              |
| `cvlc`           | Linux, with VLC     | ✓      |        |                                                       |
| `powershell.exe` | Windows, always     |        |        | WAV only                                              |

**Use WAV files** if you don't know what your users have installed. The players that come with macOS and Windows can both play them.

### Your own commands

```ts
const player = new Player({
  extendCommands: (commands) => [
    "my-player --gain %volume% %filepath%",
    ...commands,
  ],
});
```

`%filepath%` and `%volume%` are replaced with their values. With only the name of a program, the path is its only argument.

Commands don't run in a shell. You can quote arguments, but pipes, redirections, variables and so on throw an error. Don't add quotes around `%filepath%` for paths with spaces, because they already work. If you do need a shell, pass the path as an argument:

```ts
const player = new Player({
  commands: [`sh -c 'my-player "$1" | tee log.txt' sh %filepath%`],
});
```

In PowerShell code, write the path as `'%filepath%'`, with single quotes. If your command runs any other kind of code, such as a script for `ssh`, handling the path safely there is up to you.

### Extra arguments

```ts
await player.play("done.wav", { arguments: { mpv: "--speed=2" } });
```

They are only added when that audio player is the one in use, before the other arguments.

### Change the path or the volume

```ts
import path from "node:path";

const player = new Player({
  argumentValueTransformers: {
    all: { filepath: (filepath) => path.join("sounds", filepath) },
    mpv: { volume: (volume) => volume * 0.8 },
  },
});
```

The ones in `all` run first, for every audio player. By the time the ones of a specific audio player run, `volume` already has the scale of that audio player: `mpv` goes from 0 to 100, for example.

### See the command

```ts
console.log(player.createPlayCommand("done.wav"));
// afplay -v 1 done.wav
```

It takes the same options as `play()`, and doesn't run anything. The result is quoted for `sh`, or for `cmd.exe` on Windows. Don't run it in PowerShell, which follows different rules.

## Is it safe with any file name?

With the built-in commands, yes. Audio players start directly, not through a shell, so a file name can't run commands or add options. Versions before 1.1.4 did have that problem, so update if you use one of them.

What is inside of the file is up to the audio player. Some of them follow playlists, for example, so be careful with files that you don't trust.

## Contributing

With [Bun](https://bun.sh) 1.5 or later:

```sh
bun install
bun test
bun run test:players # plays a sound with each audio player that you have
```

Adding or testing more audio players is especially welcome.

This package was inspired by [play-sound](https://github.com/shime/play-sound).
