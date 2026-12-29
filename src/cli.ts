#!/usr/bin/env node
import { parseArgs } from "node:util";

import { Player } from "./player.ts";

const HELP = `
Usage: cli-sound [options] <file>

Options:
  -v, --volume <number>  0 is silent, 1 is the original volume (default: 1).
  -h, --help             Show this help.
`.trim();

function parse(): { help: boolean; volume: number; file: string } {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h", default: false },
      volume: { type: "string", short: "v", default: "1" },
    },
  });
  const [file = "", ...rest] = positionals;
  const volume = Number(values.volume.trim() || NaN);

  if (!values.help) {
    if (!file) throw new Error("No file specified");
    if (rest.length) throw new Error("Only one file can be played at a time");
    if (!Number.isFinite(volume) || volume < 0)
      throw new Error("The volume must be a number, 0 or higher");
  }
  return { help: values.help, volume, file };
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

let options: ReturnType<typeof parse>;
try {
  options = parse();
} catch (error) {
  fail(`${messageOf(error)}\n\n${HELP}`);
}

if (options.help) {
  console.log(HELP);
} else {
  try {
    await new Player({ volume: options.volume }).play(options.file);
  } catch (error) {
    fail(messageOf(error));
  }
}
