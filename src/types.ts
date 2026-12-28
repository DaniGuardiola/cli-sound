/** The values that replace `%filepath%` and `%volume%` in a command. */
export type ArgumentValues = {
  filepath: string;
  volume: number;
};

/** Functions that change the values of a command before it runs. */
export type ArgumentValueTransformers = {
  [K in keyof ArgumentValues]?: (value: ArgumentValues[K]) => ArgumentValues[K];
};

/** Transformers by audio player name, or `all` for every player. */
export type ArgumentValueTransformersMap = Record<
  string,
  ArgumentValueTransformers
>;

export type SharedOptions = {
  /**
   * The volume: 0 is silent and 1 is the original volume. Some players can go
   * higher, and some ignore it.
   *
   * @default 1
   */
  volume?: number | undefined;

  /**
   * Extra arguments for each audio player, by name. They go before the other
   * arguments.
   *
   * @example
   *   { mpv: "--speed=2" }
   */
  arguments?: Record<string, string> | undefined;

  /**
   * Functions that change the path or the volume before they are added to the
   * command, by audio player name, or `all` for every player.
   *
   * The ones in `all` run first. After that, the built-in ones run before the
   * ones of the `Player`, and the ones of `play()` run last.
   *
   * @example
   *   { all: { filepath: (file) => path.resolve("sounds", file) } }
   */
  argumentValueTransformers?: ArgumentValueTransformersMap | undefined;
};

export type PlayerOptions = SharedOptions & {
  /**
   * The commands to use instead of the built-in ones. The first one that is
   * installed is used.
   *
   * Use `%filepath%` and `%volume%` where the values go. With only the name of a
   * program, the path is its only argument.
   *
   * @example
   *   ["my-player --volume %volume% %filepath%", "other-player"]
   */
  commands?: string[] | undefined;

  /**
   * A function that receives the built-in commands and returns the ones to use.
   *
   * @example
   *   (commands) => ["my-player %filepath%", ...commands]
   */
  extendCommands?: ((defaultCommands: string[]) => string[]) | undefined;
};

export type PlayOptions = SharedOptions & {
  /** Stops the sound when it's aborted. `play()` then rejects with an `AbortError`. */
  signal?: AbortSignal | undefined;
};

/** What the audio player printed. */
export type PlayResult = {
  stdout: string;
  stderr: string;
};
