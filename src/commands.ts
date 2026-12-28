import type { ArgumentValueTransformersMap } from "./types.ts";

/** In order of preference. The README has a table with what each one supports. */
export const DEFAULT_COMMANDS: string[] = [
  'ffplay -autoexit -nodisp -af "volume=%volume%" %filepath%',
  "mpv --no-video --audio-display=no --volume=%volume% %filepath%",
  "mpg123 -g %volume% %filepath%",
  "mpg321 -g %volume% %filepath%",
  "mplayer -vo null -volume %volume% %filepath%",
  "afplay -v %volume% %filepath%",
  "play -v %volume% %filepath%", // SoX
  "omxplayer %filepath%", // `--vol` is in millibels
  "aplay %filepath%",
  "cmdmp3 %filepath%",
  "cvlc --gain=%volume% --play-and-exit %filepath%",
  `powershell.exe -c "(New-Object Media.SoundPlayer '%filepath%').PlaySync()"`,
];

function percent(volume: number): number {
  return volume * 100;
}

export const DEFAULT_TRANSFORMERS: ArgumentValueTransformersMap = {
  all: {
    filepath(filepath) {
      if (!filepath) throw new Error("No filepath specified");
      return filepath;
    },
    volume: (volume) => Math.max(0, volume),
  },
  mpv: { volume: (volume) => Math.min(1000, percent(volume)) },
  mpg123: { volume: percent },
  mpg321: { volume: percent },
  mplayer: { volume: (volume) => Math.min(10000, percent(volume)) },
};
