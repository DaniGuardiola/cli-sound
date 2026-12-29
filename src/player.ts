import { execFile as execFileCallback } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  isUrl,
  parseCommandLine,
  replacePlaceholders,
  stringifyCommandLine,
} from "./command-line.ts";
import {
  BUILT_IN_COMMANDS,
  BUILT_IN_TRANSFORMERS,
  KNOWN_FORMATS,
  type Support,
} from "./commands.ts";
import { findExecutable } from "./find-executable.ts";
import type {
  ArgumentValues,
  PlayerOptions,
  PlayOptions,
  PlayResult,
  SharedOptions,
} from "./types.ts";

const execFile = promisify(execFileCallback);

type InstalledCommand = {
  name: string;
  arguments: string[];
  executable: string;
  /** Only known for the built-in commands. */
  support: Support | undefined;
};

function findCommand(command: string): InstalledCommand | undefined {
  const [name, ...args] = parseCommandLine(command);
  if (!name) throw new Error(`Invalid command: ${command}`);
  const executable = findExecutable(name);
  if (!executable) return undefined;
  return {
    name,
    arguments: args.length ? args : ["%filepath%"],
    executable,
    support: BUILT_IN_COMMANDS.get(command),
  };
}

function canPlay({ support }: InstalledCommand, filepath: string): boolean {
  if (!support) return true;
  const url = isUrl(filepath);
  if (url && !support.urls) return false;

  const file =
    url && URL.canParse(filepath) ? new URL(filepath).pathname : filepath;
  const format = path.extname(file).toLowerCase();
  if (!KNOWN_FORMATS.includes(format)) return true;
  return support.formats?.includes(format) ?? !support.except?.includes(format);
}

/**
 * Plays sounds with the audio players that are installed.
 *
 * @example
 *   import { Player } from "cli-sound";
 *
 *   const player = new Player();
 *   await player.play("done.wav");
 */
export class Player {
  #commands: InstalledCommand[];
  #options: SharedOptions;

  /** Throws if no audio player is installed. */
  constructor({ commands, extendCommands, ...options }: PlayerOptions = {}) {
    if (commands && extendCommands)
      throw new Error(
        "Only one of 'commands' and 'extendCommands' can be specified",
      );

    const builtIn = [...BUILT_IN_COMMANDS.keys()];
    this.#options = options;
    this.#commands = (commands ?? extendCommands?.(builtIn) ?? builtIn)
      .map(findCommand)
      .filter((command) => command !== undefined);
    if (!this.#commands.length)
      throw new Error("Couldn't find a suitable audio player");

    // Fail early if a command is not supported.
    for (const command of this.#commands)
      replacePlaceholders(this.#createTemplate(command), {
        filepath: "a",
        volume: 1,
      });
  }

  #createTemplate(
    command: InstalledCommand,
    options: SharedOptions = {},
  ): string[] {
    const extra = [this.#options, options].flatMap((source) =>
      parseCommandLine(source.arguments?.[command.name] ?? ""),
    );
    return [command.name, ...extra, ...command.arguments];
  }

  #transformValues(
    values: ArgumentValues,
    target: string,
    options: SharedOptions,
  ): ArgumentValues {
    let { filepath, volume } = values;
    for (const source of [
      BUILT_IN_TRANSFORMERS,
      this.#options.argumentValueTransformers,
      options.argumentValueTransformers,
    ]) {
      const transformers = source?.[target];
      if (transformers?.filepath) filepath = transformers.filepath(filepath);
      if (transformers?.volume) volume = transformers.volume(volume);
    }

    if (typeof filepath !== "string")
      throw new TypeError(
        `The file path must be a string, received ${typeof filepath}`,
      );
    if (!filepath) throw new Error("No file path specified");
    if (!Number.isFinite(volume) || volume < 0)
      throw new TypeError(
        `The volume must be a number, 0 or higher, received ${volume}`,
      );
    return { filepath, volume };
  }

  /** Chooses the command for a file, and fills in its arguments. */
  #prepare(filePath: string, options: SharedOptions) {
    if (typeof filePath !== "string")
      throw new TypeError(
        `The file path must be a string, received ${typeof filePath}`,
      );

    const volume = options.volume ?? this.#options.volume ?? 1;
    const values = this.#transformValues(
      { filepath: filePath, volume },
      "all",
      options,
    );
    if (/^file:\/\//i.test(values.filepath))
      values.filepath = fileURLToPath(values.filepath);

    const command = this.#commands.find((command) =>
      canPlay(command, values.filepath),
    );
    if (!command) {
      const names = this.#commands.map(({ name }) => name).join(", ");
      throw new Error(
        `None of the installed audio players (${names}) can play this: ${values.filepath}`,
      );
    }

    const finalValues = this.#transformValues(values, command.name, options);
    const [, ...args] = replacePlaceholders(
      this.#createTemplate(command, options),
      finalValues,
    );
    return { command, args, filepath: finalValues.filepath };
  }

  /**
   * Returns the command that `play` would run, without running it.
   *
   * It's quoted for the default shell of the platform (`sh`, or `cmd.exe` on
   * Windows), which is the one `child_process.exec` uses. Don't run it in
   * PowerShell, which follows different rules.
   */
  createPlayCommand(filePath: string, options: SharedOptions = {}): string {
    const { command, args } = this.#prepare(filePath, options);
    return stringifyCommandLine([command.executable, ...args]);
  }

  /**
   * Plays an audio file, or a URL if there is an audio player that can.
   *
   * The promise resolves with the output of the audio player when the sound
   * ends, and rejects if the audio player fails. With the built-in commands, it
   * also rejects if the file doesn't exist.
   */
  async play(
    filePath: string,
    { signal, ...options }: PlayOptions = {},
  ): Promise<PlayResult> {
    const { command, args, filepath } = this.#prepare(filePath, options);

    // Some players, like ffplay, don't fail when the file doesn't exist. Other
    // commands could play it somewhere else, for example through ssh.
    if (command.support && !isUrl(filepath)) await access(filepath);

    return await execFile(command.executable, args, {
      // Some players print their progress all the time. With the default limit of
      // 1 MB, they would be stopped in the middle of a long sound.
      maxBuffer: Infinity,
      windowsHide: true,
      ...(signal && { signal }),
    });
  }
}
