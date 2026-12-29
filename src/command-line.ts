import path from "node:path";

import type { ArgumentValues } from "./types.ts";

const PLACEHOLDER = /%(filepath|volume)%/g;

const POWERSHELL = /^(powershell|pwsh)(\.exe)?$/i;
const POSIX_SHELL = /^(a|ba|c|da|fi|k|mk|rba|tc|z)?sh(\.exe)?$/i;
const CMD = /^cmd(\.exe)?$/i;
// Also finds it in shell code, but not in the name of a folder of another player.
const SOX = /(^|[^\w.-])(play|sox)(_ng)?(\.exe)?(?![\w.-]|[\\/][\w.])/i;

function isWindows(platform: NodeJS.Platform) {
  return platform === "win32";
}

/**
 * Splits a command template into its arguments, following the quoting rules of
 * the platform's shell.
 *
 * Players are started without a shell, so templates that need one (pipes,
 * redirections, variables...) are rejected instead of silently misbehaving.
 */
export function parseCommandLine(
  commandLine: string,
  platform: NodeJS.Platform = process.platform,
): string[] {
  return isWindows(platform)
    ? parseWindows(commandLine)
    : parsePosix(commandLine);
}

function unsupportedSyntax(syntax: string, commandLine: string) {
  return new Error(
    `Unsupported shell syntax (${syntax}) in command: ${commandLine}\n` +
      "Players are not run through a shell. Quote the character if it is meant literally.",
  );
}

function parsePosix(commandLine: string) {
  const args: string[] = [];
  let current: string | undefined;
  let quote: string | undefined;

  for (let i = 0; i < commandLine.length; i++) {
    const char = commandLine.charAt(i);

    if (quote === "'") {
      if (char === "'") quote = undefined;
      else current = (current ?? "") + char;
    } else if (char === "\\") {
      const next = commandLine[++i];
      if (next === undefined) throw unsupportedSyntax("\\", commandLine);
      const isEscape = !quote || '"\\$`'.includes(next);
      current = (current ?? "") + (isEscape ? next : char + next);
    } else if (char === "`" || /^\$[\w{(?!@*#$-]/.test(commandLine.slice(i))) {
      throw unsupportedSyntax(char, commandLine);
    } else if (quote) {
      if (char === quote) quote = undefined;
      else current = (current ?? "") + char;
    } else if (char === "'" || char === '"') {
      quote = char;
      current ??= "";
    } else if (" \t\n".includes(char)) {
      if (current !== undefined) args.push(current);
      current = undefined;
    } else if (
      "|&;<>*?".includes(char) ||
      ("~#".includes(char) && current === undefined)
    ) {
      throw unsupportedSyntax(char, commandLine);
    } else {
      current = (current ?? "") + char;
    }
  }

  if (quote) throw new Error(`Unclosed quote in command: ${commandLine}`);
  if (current !== undefined) args.push(current);
  return args;
}

function parseWindows(commandLine: string) {
  const variable = commandLine
    .replace(PLACEHOLDER, "")
    .match(/%[a-z_][\w ()]*(:[^%]*)?%/i);
  if (variable) throw unsupportedSyntax(variable[0], commandLine);

  const args: string[] = [];
  let current: string | undefined;
  let quoted = false;

  for (let i = 0; i < commandLine.length; i++) {
    const char = commandLine.charAt(i);

    if (char === "\\") {
      // Backslashes are only special right before a double quote.
      const [backslashes] = commandLine.slice(i).match(/^\\+/)!;
      i += backslashes.length - 1;
      current ??= "";
      if (commandLine[i + 1] === '"') {
        current += "\\".repeat(Math.floor(backslashes.length / 2));
        if (backslashes.length % 2) {
          current += '"';
          i++;
        }
      } else current += backslashes;
    } else if (quoted && char === '"' && commandLine[i + 1] === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
      current ??= "";
    } else if (quoted) {
      current = (current ?? "") + char;
    } else if (" \t\n".includes(char)) {
      if (current !== undefined) args.push(current);
      current = undefined;
    } else if ("|&<>".includes(char)) {
      throw unsupportedSyntax(char, commandLine);
    } else {
      // A caret escapes the next character.
      const literal = char === "^" ? (commandLine[++i] ?? "") : char;
      current = (current ?? "") + literal;
    }
  }

  if (quoted) throw new Error(`Unclosed quote in command: ${commandLine}`);
  if (current !== undefined) args.push(current);
  return args;
}

/**
 * Replaces the placeholders of a parsed command with their values.
 *
 * Each value stays inside the argument that contains its placeholder, so it can
 * never add arguments. Commands that would evaluate the path as code are
 * rejected, except for PowerShell strings, where it's escaped.
 */
export function replacePlaceholders(
  words: string[],
  values: ArgumentValues,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const safeValues = {
    ...values,
    filepath: toLiteralPath(values.filepath, platform),
  };
  const names = words.map((word) => path.win32.basename(word));

  return words.map((word, index) => {
    if (!word.includes("%filepath%")) return replaceValues(word, safeValues);

    const wordsAfter = (program: RegExp) => {
      const position = names.findIndex((name) => program.test(name));
      return position !== -1 && position < index
        ? words.slice(position + 1, index)
        : undefined;
    };
    const shellWords = wordsAfter(POSIX_SHELL);
    const powerShellWords = wordsAfter(POWERSHELL);

    if (
      wordsAfter(CMD) ||
      word.startsWith("|") || // SoX runs these as commands
      (shellWords && !isShellArgument(shellWords, word))
    )
      throw new Error(
        "The file path can't be used inside of shell code. " +
          `Pass it as a separate argument instead, for example: sh -c 'player "$1"' sh %filepath%`,
      );

    const isSox = words.slice(0, index + 1).some((word) => SOX.test(word));
    if (isSox && /^(https?|ftp):/i.test(word))
      throw new Error("URLs can't be played safely with SoX");
    const wordValues = isSox
      ? {
          ...safeValues,
          filepath: toSoxPath(
            safeValues.filepath,
            platform,
            words[index - 1] === "--no-glob",
          ),
        }
      : safeValues;

    return powerShellWords && !isScriptArgument(powerShellWords)
      ? replaceInPowerShell(words, word, wordValues)
      : replaceValues(word, wordValues);
  });
}

function replaceValues(word: string, values: ArgumentValues) {
  return word.replace(PLACEHOLDER, (_, name: keyof ArgumentValues) =>
    String(values[name]),
  );
}

/** Whether a path is a URL, and not a file. */
export function isUrl(filepath: string): boolean {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(filepath);
}

/**
 * Makes sure that a player can only read the path as the name of a file, or as
 * a URL.
 */
function toLiteralPath(filepath: string, platform: NodeJS.Platform) {
  // SoX downloads URLs through a shell, with the URL in double quotes.
  if (/^(https?|ftp):\/\//i.test(filepath))
    return filepath.replace(/["$`\\\s]|%(?![\da-f]{2})/gi, encodeURIComponent);

  // Names that start with a symbol can have a special meaning, like "-x.mp3" (an
  // option) or "|x.mp3" (a command in SoX). FFmpeg reads "12:30.mp3" as a URL.
  // With a leading "./" they are files.
  const startsPlain =
    /^[\p{L}\p{N}_./~]/u.test(filepath) ||
    (isWindows(platform) && filepath.startsWith("\\"));
  const hasDrive = isWindows(platform) && /^([a-z]:|\\)/i.test(filepath);
  const hasProtocol = !hasDrive && /^[^/]*:(?!\/\/)/.test(filepath);
  return startsPlain && !hasProtocol ? filepath : `./${filepath}`;
}

/**
 * Makes SoX read the path as the name of one file.
 *
 * By itself, SoX expands wildcards, braces and "~", downloads URLs through a
 * shell, and runs the entries of a playlist that start with "|" as commands.
 */
function toSoxPath(
  filepath: string,
  platform: NodeJS.Platform,
  isLiteral: boolean,
) {
  if (/^(https?|ftp):/i.test(filepath))
    throw new Error("URLs can't be played safely with SoX");
  if (/\.(m3u|pls)(\?|$)/i.test(filepath))
    throw new Error("Playlists can't be played safely with SoX");

  const isExplicit = isWindows(platform)
    ? /^([a-z]:|[\\/.])/i.test(filepath)
    : /^[/.]/.test(filepath);
  const literalPath = isExplicit ? filepath : `./${filepath}`;

  if (isWindows(platform)) {
    // Wildcards can't be escaped there, and Windows can turn characters outside
    // of ASCII into them. The start can be "\\?\", for long paths. SoX also loses
    // the drive of "C:a.wav", and reads short names like "A~1.WAV" as the long
    // name, which can have any character.
    if (
      /[^ -~]|[*?"<>|]/.test(literalPath.replace(/^\\\\\?\\/, "")) ||
      /^[a-z]:(?![\\/])/i.test(literalPath) ||
      /~\d[^\\/]*$/.test(literalPath)
    )
      throw new Error(
        "On Windows, SoX can only play safely paths with ASCII characters that are valid in file names, " +
          'without short names like "A~1.WAV", and with a slash after the drive',
      );
    return literalPath;
  }
  return isLiteral ? literalPath : literalPath.replace(/[*?[\]{}\\]/g, "\\$&");
}

/** Whether a word after `sh` is an argument of the script, and not code. */
function isShellArgument(previousWords: string[], word: string) {
  const code = previousWords.findIndex((word) =>
    /^-(\w*c\w*|-command)$/.test(word),
  );
  const [script = "-", ...rest] = previousWords.slice(code + 1);
  return (
    word === "%filepath%" &&
    // After `-c`, the code has to be the next word. In `-c -o pipefail %filepath%`,
    // the path would be the code.
    [script, ...(code === -1 ? rest : [])].some((word) => !/^[-+]/.test(word))
  );
}

/** Whether a word after `powershell` is an argument of a `-File` script. */
function isScriptArgument(previousWords: string[]) {
  return /^(-(noprofile|nop|nologo|noninteractive|noni|sta|mta) |-(executionpolicy|ep|ex|windowstyle|w|version) \S+ )*-(file|f) /i.test(
    previousWords.join(" ") + " ",
  );
}

/**
 * PowerShell evaluates its arguments as code, so the path must be the content
 * of a string literal in it.
 */
function replaceInPowerShell(
  words: string[],
  word: string,
  values: ArgumentValues,
) {
  // Everything around the quoted placeholders must be free of open quotes.
  const isQuoted = words
    .join(" ")
    .split("'%filepath%'")
    .map((code) => code.replace(/'[^'\u2018-\u201b]*'/g, ""))
    .every((code) => !/%filepath%|["'`\u2018-\u201e]/.test(code));
  if (!isQuoted)
    throw new Error(
      "In PowerShell code, the file path must be written as '%filepath%' " +
        "(including the single quotes), and only single quotes are supported. " +
        "To run a script, use -File",
    );

  return replaceValues(word, {
    // PowerShell also treats typographic quotes as single quotes.
    filepath: values.filepath.replace(/['\u2018-\u201b]/g, "$&$&"),
    volume: Number(values.volume),
  });
}

/**
 * Joins arguments into a command that the platform's default shell (`sh` or
 * `cmd.exe`) reads back as the same arguments.
 */
export function stringifyCommandLine(
  args: string[],
  platform: NodeJS.Platform = process.platform,
): string {
  return args.map(isWindows(platform) ? quoteWindows : quotePosix).join(" ");
}

function quotePosix(arg: string) {
  if (/^[\w@%+=:,./-]+$/.test(arg)) return arg;
  return `'${arg.replaceAll("'", `'\\''`)}'`;
}

function quoteWindows(arg: string) {
  if (/[\r\n]/.test(arg))
    throw new Error("Line breaks can't be used in a Windows command");
  if (/^[\w@+=:,./\\-]+$/.test(arg)) return arg;

  // Quote for the program, which parses its own command line...
  const quoted = `"${arg.replace(
    /(\\*)("|$)/g,
    (_, backslashes: string, quote: string) =>
      backslashes + backslashes + (quote && '\\"'),
  )}"`;

  // ...and then for cmd.exe, where quotes don't protect these characters. Every
  // character is escaped because cmd.exe expands variables before it reads the
  // escapes, so "%NAME:a=b%" would still work if only the symbols were.
  return /[%!"]/.test(arg) ? quoted.replace(/./gsu, "^$&") : quoted;
}
