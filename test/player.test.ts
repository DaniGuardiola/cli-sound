import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { findExecutable } from "../src/find-executable.ts";
import { Player } from "../src/index.ts";

const FAKE_PLAYER = path.join(import.meta.dir, "print-arguments.mjs");
const COMMAND = `node "${FAKE_PLAYER}" %volume% %filepath%`;

const directory = mkdtempSync(path.join(tmpdir(), "cli-sound-"));
afterAll(() => rmSync(directory, { recursive: true }));

function script(name: string, code: string) {
  const file = path.join(directory, name);
  writeFileSync(file, code);
  return `node "${file}" %filepath%`;
}

describe("transformers", () => {
  const add = (text: string) => ({
    filepath: (filepath: string) => filepath + text,
  });

  test("run once each: all, then the player's, and the ones of play() last", async () => {
    const player = new Player({
      commands: [COMMAND],
      argumentValueTransformers: { node: add("3"), all: add("1") },
    });
    const { stdout } = await player.play("a", {
      argumentValueTransformers: { node: add("4"), all: add("2") },
    });
    expect(JSON.parse(stdout)).toEqual(["1", "a1234"]);
  });

  test("get the volume, also when it's the default one", async () => {
    const half = { all: { volume: (volume: number) => volume / 2 } };
    const player = new Player({
      commands: [COMMAND],
      argumentValueTransformers: half,
    });
    expect(JSON.parse((await player.play("a")).stdout)).toEqual(["0.5", "a"]);
    expect(
      JSON.parse((await player.play("a", { volume: 0.5 })).stdout),
    ).toEqual(["0.25", "a"]);
  });
});

describe("play", () => {
  test("lets players print more than 1 MB", async () => {
    const size = 3 * 1024 * 1024;
    const command = script(
      "noisy.mjs",
      `process.stderr.write("x".repeat(${size}))`,
    );
    const { stderr } = await new Player({ commands: [command] }).play("a");
    expect(stderr.length).toBe(size);
  });

  test("stops when the signal is aborted", async () => {
    const command = script("endless.mjs", "setInterval(() => {}, 1000)");
    const controller = new AbortController();
    const playing = new Player({ commands: [command] }).play("a", {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 100);
    await expect(playing).rejects.toMatchObject({ name: "AbortError" });
  });

  test("rejects when the player fails", async () => {
    const command = script(
      "failing.mjs",
      `console.error("no sound"); process.exit(3)`,
    );
    await expect(
      new Player({ commands: [command] }).play("a"),
    ).rejects.toMatchObject({
      code: 3,
      stderr: "no sound\n",
    });
  });
});

describe("finding a player", () => {
  const originalPath = process.env["PATH"];
  const originalDirectory = process.cwd();
  const extension = process.platform === "win32" ? ".exe" : "";
  const inDirectory = (...names: string[]) => path.join(directory, ...names);

  beforeAll(() => {
    for (const folder of ["first", "second", "current"])
      mkdirSync(inDirectory(folder));
    mkdirSync(inDirectory("first", `player${extension}`));
    for (const file of [
      `second/player${extension}`,
      `current/local${extension}`,
    ]) {
      writeFileSync(inDirectory(file), "");
      chmodSync(inDirectory(file), 0o755);
    }
    writeFileSync(inDirectory("second", "not-executable"), "");
    process.env["PATH"] = [
      "",
      inDirectory("first"),
      inDirectory("second"),
    ].join(path.delimiter);
    process.chdir(inDirectory("current"));
  });
  afterAll(() => {
    process.env["PATH"] = originalPath;
    process.chdir(originalDirectory);
  });

  test("searches the PATH, and ignores folders and other files", () => {
    expect(findExecutable("player")).toBe(
      inDirectory("second", `player${extension}`),
    );
    expect(findExecutable("not-executable")).toBeUndefined();
    expect(findExecutable("missing")).toBeUndefined();
  });

  test("doesn't run programs from the current folder unless it's asked to", () => {
    expect(findExecutable("local")).toBeUndefined();
    expect(findExecutable("./local")).toEndWith(
      path.join("current", `local${extension}`),
    );
  });

  test("fails when none is installed", () => {
    expect(
      () => new Player({ commands: ["missing", "not-executable"] }),
    ).toThrow("Couldn't find a suitable audio player");
  });
});
