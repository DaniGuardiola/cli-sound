import type { ArgumentValueTransformersMap } from "./types.ts";

const MP3 = [".mp3", ".mp2", ".mp1", ".mpga"];
const WAV = [".wav", ".wave"];

const PLAYLISTS = [".m3u", ".pls"];

/** The formats that decide which player to use. Others could be anything. */
export const KNOWN_FORMATS: string[] = [
  ...[...MP3, ...WAV, ...PLAYLISTS],
  ...[
    ".aac",
    ".aif",
    ".aiff",
    ".au",
    ".caf",
    ".flac",
    ".m4a",
    ".mid",
    ".midi",
    ".mka",
  ],
  ...[".mp4", ".oga", ".ogg", ".opus", ".voc", ".weba", ".webm", ".wma"],
];

/** What a built-in command can play: only some `formats`, or any `except` some. */
export type Support = { formats?: string[]; except?: string[]; urls: boolean };

/** In order of preference. The README has a table with the same information. */
export const BUILT_IN_COMMANDS: ReadonlyMap<string, Support> = new Map<
  string,
  Support
>([
  ['ffplay -autoexit -nodisp -af "volume=%volume%" %filepath%', { urls: true }],
  [
    "mpv --no-video --audio-display=no --volume=%volume% %filepath%",
    { urls: true },
  ],
  ["mpg123 -f %volume% %filepath%", { formats: MP3, urls: true }],
  ["mpg321 -g %volume% %filepath%", { formats: MP3, urls: true }],
  ["mplayer -vo null -softvol -volume %volume% %filepath%", { urls: true }],
  ["afplay -v %volume% %filepath%", { except: PLAYLISTS, urls: false }],
  ["play -v %volume% %filepath%", { except: PLAYLISTS, urls: false }], // SoX
  ["omxplayer %filepath%", { urls: true }], // `--vol` is in millibels
  ["aplay %filepath%", { formats: [...WAV, ".au", ".voc"], urls: false }],
  ["cmdmp3 %filepath%", { formats: MP3, urls: false }],
  ["cvlc --gain=%volume% --play-and-exit %filepath%", { urls: true }],
  [
    `powershell.exe -c "(New-Object Media.SoundPlayer '%filepath%').PlaySync()"`,
    { formats: WAV, urls: true },
  ],
]);

function percent(volume: number): number {
  return volume * 100;
}

export const BUILT_IN_TRANSFORMERS: ArgumentValueTransformersMap = {
  all: { volume: (volume) => Math.max(0, volume) },
  // mpv cubes the volume. This way, 0.5 is as loud as in the others.
  mpv: {
    volume: (volume) => Math.min(1000, Math.round(percent(Math.cbrt(volume)))),
  },
  mpg123: { volume: (volume) => Math.round(volume * 32768) },
  mpg321: { volume: percent },
  mplayer: { volume: (volume) => Math.min(10000, percent(volume)) },
};
