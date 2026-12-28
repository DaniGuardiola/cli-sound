import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import path from "node:path";

function run(...args: string[]) {
  const cli = path.join(import.meta.dir, "../src/cli.ts");
  // Without a PATH, no audio player is found, so the tests don't make noise.
  const env = { ...process.env, PATH: "" };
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
  expect(run("--help")).toMatchObject({ status: 0, stderr: "" });
  expect(run("-h").stdout).toStartWith("Usage: cli-sound");
});

test("explains what is wrong with the arguments", () => {
  for (const [args, message] of [
    [[], "No file specified"],
    [["a.mp3", "b.mp3"], "Only one file"],
    [["--volume", "loud", "a.mp3"], "The volume must be a number"],
    [["-v", "", "a.mp3"], "The volume must be a number"],
    [["--loop", "a.mp3"], "Unknown option"],
  ] as const) {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr).toStartWith(message);
    expect(stderr).toContain("Usage: cli-sound");
  }
});

test("accepts the options before and after the file", () => {
  for (const args of [
    ["-v", "0.5", "a.mp3"],
    ["a.mp3", "--volume=0.5"],
  ])
    expect(run(...args)).toEqual({
      status: 1,
      stdout: "",
      stderr: "Couldn't find a suitable audio player\n",
    });
});
