import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";

import {
  parseCommandLine,
  replacePlaceholders,
  stringifyCommandLine,
} from "./command-line.ts";
import { DEFAULT_COMMANDS, DEFAULT_TRANSFORMERS } from "./commands.ts";
import { findExecutable } from "./find-executable.ts";
import type {
  ArgumentValues,
  PlayerOptions,
  PlayOptions,
  PlayResult,
  SharedOptions,
} from "./types.ts";

const execFile = promisify(execFileCallback);

const COMMAND = /^(?<name>\S+)( (?<arguments>.+))?$/;

type Command = { name: string; arguments: string };

function splitCommand(command: string): Command {
  const { name, arguments: args = "%filepath%" } =
    command.match(COMMAND)?.groups ?? {};
  if (!name) throw new Error(`Invalid command: ${command}`);
  return { name, arguments: args };
}

/**
 * Plays sounds with the first audio player that is installed.
 *
 * @example
 *   import { Player } from "cli-sound";
 *
 *   const player = new Player();
 *   await player.play("path/to/sound.mp3");
 */
export class Player {
  #command: Command;
  #executable: string;
  #options: SharedOptions;

  /** Throws if none of the audio players is installed. */
  constructor({ commands, extendCommands, ...options }: PlayerOptions = {}) {
    if (commands && extendCommands)
      throw new Error(
        "Only one of 'commands' and 'extendCommands' can be specified",
      );

    const candidates =
      commands ?? extendCommands?.([...DEFAULT_COMMANDS]) ?? DEFAULT_COMMANDS;
    const found = findCommand(candidates.map(splitCommand));
    if (!found) throw new Error("Couldn't find a suitable audio player");

    this.#command = found.command;
    this.#executable = found.executable;
    this.#options = options;

    // Fail early if the command is not supported.
    replacePlaceholders(this.#parseCommand(), { filepath: "a", volume: 1 });
  }

  #transformValues(filepath: string, options: SharedOptions): ArgumentValues {
    const values = {
      filepath,
      volume: options.volume ?? this.#options.volume ?? 1,
    };

    for (const target of ["all", this.#command.name])
      for (const transformers of [
        DEFAULT_TRANSFORMERS,
        this.#options.argumentValueTransformers,
        options.argumentValueTransformers,
      ]) {
        const { filepath, volume } = transformers?.[target] ?? {};
        if (filepath) values.filepath = filepath(values.filepath);
        if (volume) values.volume = volume(values.volume);
      }

    return values;
  }

  #parseCommand(options: SharedOptions = {}): string[] {
    const { name, arguments: args } = this.#command;
    return parseCommandLine(
      [name, this.#options.arguments?.[name], options.arguments?.[name], args]
        .filter(Boolean)
        .join(" "),
    );
  }

  /** Returns the name of the audio player, followed by its arguments. */
  #createArguments(filePath: string, options: SharedOptions): string[] {
    if (typeof filePath !== "string")
      throw new TypeError(
        `The file path must be a string, received ${typeof filePath}`,
      );

    const values = this.#transformValues(filePath, options);
    if (typeof values.filepath !== "string")
      throw new TypeError("The transformed file path must be a string");

    return replacePlaceholders(this.#parseCommand(options), values);
  }

  /**
   * Returns the command that `play` would run, without running it.
   *
   * It's quoted for the default shell of the platform (`sh`, or `cmd.exe` on
   * Windows), which is the one `child_process.exec` uses. Don't run it in
   * PowerShell, which follows different rules.
   */
  createPlayCommand(filePath: string, options: SharedOptions = {}): string {
    return stringifyCommandLine(this.#createArguments(filePath, options));
  }

  /**
   * Plays an audio file or URL.
   *
   * The promise resolves with the output of the audio player when the sound
   * ends, and rejects if the audio player fails.
   */
  async play(
    filePath: string,
    { signal, ...options }: PlayOptions = {},
  ): Promise<PlayResult> {
    const [, ...args] = this.#createArguments(filePath, options);
    return await execFile(this.#executable, args, {
      // Some players print their progress all the time. With the default limit of
      // 1 MB, they would be stopped in the middle of a long sound.
      maxBuffer: Infinity,
      ...(signal && { signal }),
    });
  }
}

function findCommand(
  commands: Command[],
): { command: Command; executable: string } | undefined {
  for (const command of commands) {
    const executable = findExecutable(command.name);
    if (executable) return { command, executable };
  }
  return undefined;
}
