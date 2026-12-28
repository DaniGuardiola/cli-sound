import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = mkdtempSync(path.join(tmpdir(), "cli-sound-"));
const log = path.join(folder, "log.txt");
const sound = path.join(folder, "a.mp3");
writeFileSync(sound, "");
writeFileSync(path.join(folder, "afplay"), `#!/bin/sh\necho "$@" > '${log}'\n`);
chmodSync(path.join(folder, "afplay"), 0o755);
afterAll(() => rmSync(folder, { recursive: true }));

function run(PATH: string, ...args: string[]) {
  const cli = path.join(import.meta.dir, "../src/cli.ts");
  const env = { ...process.env, PATH };
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [cli, ...args],
    {
      env,
      encoding: "utf8",
    },
  );
  return { status, stdout, stderr };
}

test("prints the help", () => {
  expect(run("", "--help")).toMatchObject({ status: 0, stderr: "" });
  expect(run("", "-h").stdout).toStartWith("Usage: cli-sound");
});

test("explains what is wrong with the arguments", () => {
  for (const [args, message] of [
    [[], "No file specified"],
    [["a.mp3", "b.mp3"], "Only one file"],
    [["--volume", "loud", "a.mp3"], "The volume must be a number"],
    [["-v", " ", "a.mp3"], "The volume must be a number"],
    [["--volume=-1", "a.mp3"], "The volume must be a number"],
    [["--volume=Infinity", "a.mp3"], "The volume must be a number"],
    [["--loop", "a.mp3"], "Unknown option"],
  ] as const) {
    const { status, stderr } = run("", ...args);
    expect(status).toBe(1);
    expect(stderr).toStartWith(message);
    expect(stderr).toContain("Usage: cli-sound");
  }
});

test("fails without the help when it can't play", () => {
  expect(run("", "a.mp3")).toEqual({
    status: 1,
    stdout: "",
    stderr: "Couldn't find a suitable audio player\n",
  });
});

// On Windows, only real .exe files can be players.
test.skipIf(process.platform === "win32")(
  "plays the file with the volume",
  async () => {
    for (const [args, expected] of [
      [["-v", "0.5", sound], `-v 0.5 ${sound}\n`],
      [[sound, "--volume=0.2"], `-v 0.2 ${sound}\n`],
      [[sound], `-v 1 ${sound}\n`],
    ] as const) {
      expect(run(folder, ...args)).toEqual({
        status: 0,
        stdout: "",
        stderr: "",
      });
      expect(await Bun.file(log).text()).toBe(expected);
    }
  },
);
