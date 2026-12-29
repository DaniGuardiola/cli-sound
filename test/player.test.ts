import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { findExecutable } from "../src/find-executable.ts";
import { Player, type PlayerOptions, type PlayOptions } from "../src/index.ts";

setDefaultTimeout(30_000);

const isWindows = process.platform === "win32";
const FAKE_PLAYER = path.join(import.meta.dir, "print-arguments.mjs");
const COMMAND = `node "${FAKE_PLAYER}" %volume% %filepath%`;

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "cli-sound-")));
const originalPath = process.env["PATH"];
const originalFolder = process.cwd();
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(root, "test-"));
});
afterEach(() => {
  process.env["PATH"] = originalPath;
  process.chdir(originalFolder);
});
afterAll(() => rmSync(root, { recursive: true }));

/** Creates an executable file, and returns its path. */
function install(name: string, code = "") {
  const file = path.join(
    folder,
    isWindows && !path.extname(name) ? `${name}.exe` : name,
  );
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, code);
  chmodSync(file, 0o755);
  return file;
}

/** The arguments for a file, when only these programs are installed. */
function commandFor(
  installed: string[],
  file: string,
  playOptions?: PlayOptions,
  playerOptions?: PlayerOptions,
) {
  for (const name of installed) install(name);
  process.env["PATH"] = folder;
  return new Player(playerOptions)
    .createPlayCommand(file, playOptions)
    .replace(folder + path.sep, "")
    .replace(".exe", "")
    .replace(/^"(\w+)"/, "$1"); // Windows quotes the path of the temporary folder;
}

function script(name: string, code: string) {
  const file = path.join(folder, name);
  writeFileSync(file, code);
  return `node "${file}" %filepath%`;
}

async function until(condition: () => boolean) {
  while (!condition()) await Bun.sleep(10);
}

describe("built-in commands", () => {
  test("get the volume in the scale of each player", () => {
    const commands = (volume: number) =>
      [
        "ffplay",
        "mpv",
        "mpg123",
        "mpg321",
        "mplayer",
        "afplay",
        "play",
        "cvlc",
      ].map((name) => {
        rmSync(folder, { recursive: true });
        return commandFor([name], "a.mp3", { volume });
      });
    expect(commands(0.5)).toEqual([
      "ffplay -autoexit -nodisp -af volume=0.5 a.mp3",
      "mpv --no-video --audio-display=no --volume=79 a.mp3",
      "mpg123 -f 16384 a.mp3",
      "mpg321 -g 50 a.mp3",
      "mplayer -vo null -softvol -volume 50 a.mp3",
      "afplay -v 0.5 a.mp3",
      "play -v 0.5 ./a.mp3",
      "cvlc --gain=0.5 --play-and-exit a.mp3",
    ]);
    expect(commands(-1).join()).toBe(commands(0).join());
    expect(commands(2000)[1]).toContain("--volume=1000 ");
    expect(commands(1000)[4]).toContain("-volume 10000 ");
  });

  test("are skipped when they can't play the file", () => {
    const all = ["mpg123", "afplay", "aplay"];
    expect(commandFor(all, "a.mp3")).toStartWith("mpg123");
    expect(commandFor(all, "a.WAV")).toStartWith("afplay");
    expect(commandFor(all, "https://a.b/c.mp3?d=e.wav")).toStartWith("mpg123");
    // Without a known extension, it could be anything.
    for (const name of [
      "sound",
      "Vol. 2",
      "https://radio.example.com:80/",
      "https://a.b/c.php?d",
    ])
      expect(commandFor(all, name)).toStartWith("mpg123");
    expect(commandFor(["play", "cvlc"], "a.m3u")).toStartWith("cvlc");
  });

  test("fail when none of them can play the file", () => {
    expect(() => commandFor(["aplay"], "a.mp3")).toThrow(
      "audio players (aplay) can play this",
    );
    expect(() => commandFor(["aplay"], "https://a.b/c.wav")).toThrow(
      "can play this",
    );
    expect(commandFor(["aplay"], "a.wav")).toBe("aplay a.wav");
  });

  test("fail when the file doesn't exist", async () => {
    install("ffplay");
    process.env["PATH"] = folder;
    const missing = path.join(folder, "missing.wav");
    await expect(new Player().play(missing)).rejects.toMatchObject({
      code: "ENOENT",
      path: missing,
    });
  });
});

test("file:// URLs are read as files", () => {
  const file = path.join(folder, "a b.wav");
  const player = new Player({ commands: [COMMAND] });
  expect(player.createPlayCommand(pathToFileURL(file).href)).toBe(
    player.createPlayCommand(file),
  );
});

// On Windows, only real .exe files can be players.
describe.skipIf(isWindows)("play() with a built-in command", () => {
  const start = (name: string) => {
    install(name, `#!/bin/sh\necho "$0" "$@"\n`);
    process.env["PATH"] = folder;
    return new Player({ volume: 0.5 });
  };

  test("starts the program that was found, also if the PATH changes", async () => {
    const player = start("afplay");
    const sound = install("a.wav");
    process.env["PATH"] = "/usr/bin:/bin";
    const { stdout } = await player.play(sound);
    expect(stdout).toBe(`${path.join(folder, "afplay")} -v 0.5 ${sound}\n`);
  });

  test("doesn't look for URLs in the disk", async () => {
    for (const url of ["https://a.b/c.mp3", "rtsp://a.b/c"])
      expect((await start("ffplay").play(url)).stdout).toEndWith(` ${url}\n`);
  });

  test("checks the file that the transformers return", async () => {
    const sound = install("sounds/a.mp3");
    const { stdout } = await start("mpg123").play("a.wav", {
      argumentValueTransformers: { all: { filepath: () => sound } },
    });
    expect(stdout).toEndWith(` ${sound}\n`);
  });
});

describe("options", () => {
  const options = (name: string) => ({ arguments: { mpv: `--${name}="a b"` } });

  test("of play() win over the ones of the player", () => {
    expect(
      commandFor(
        ["mpv"],
        "a.wav",
        { volume: 0.1, ...options("two") },
        { volume: 0.9, ...options("one") },
      ),
    ).toMatch(
      /^mpv ['"]--one=a b['"] ['"]--two=a b['"] --no-video .* --volume=46 a\.wav$/,
    );
  });

  test("extendCommands and commands", () => {
    const installed = ["mine", "mpv"];
    const extendCommands = (commands: string[]) => {
      commands.unshift("mine");
      return commands;
    };
    expect(commandFor(installed, "a.wav", {}, { extendCommands })).toBe(
      "mine a.wav",
    );
    expect(commandFor(installed, "a.wav")).toStartWith("mpv");
    expect(
      commandFor(
        installed,
        "a.wav",
        {},
        { commands: ["other", "mine -x %filepath%"] },
      ),
    ).toBe("mine -x a.wav");
    expect(() => new Player({ commands: ["mine"], extendCommands })).toThrow(
      "Only one of",
    );
    install("sh");
    expect(
      () => new Player({ commands: ["mine", "sh -c 'x %filepath%'"] }),
    ).toThrow("shell code");
    expect(() => new Player({ commands: ["mine", "other | x"] })).toThrow(
      "shell syntax",
    );
  });
});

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

  test("receive the volume in the scale of the player", () => {
    const received: number[] = [];
    const volume = (value: number) => {
      received.push(value);
      return value / 2;
    };
    const argumentValueTransformers = { all: { volume }, mpv: { volume } };
    expect(
      commandFor(["mpv"], "a.wav", { argumentValueTransformers }),
    ).toContain("--volume=39.5 ");
    expect(received).toEqual([1, 79]);
  });

  test("can't return something that isn't a path or a volume", () => {
    for (const target of ["all", "mpv"]) {
      const run = (transformers: object) =>
        commandFor(["mpv"], "a.wav", {
          argumentValueTransformers: { [target]: transformers },
        });
      expect(() => run({ filepath: () => "" })).toThrow("No file path");
      expect(() => run({ filepath: () => ["a"] })).toThrow(TypeError);
      for (const volume of [-1, NaN, Infinity, "1; id", undefined])
        expect(() => run({ volume: () => volume })).toThrow(
          "The volume must be a number",
        );
    }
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

  test("stops the audio player when the signal is aborted", async () => {
    const id = path.join(folder, "id");
    const command = script(
      "endless.mjs",
      `import { renameSync, writeFileSync } from "node:fs";
      writeFileSync(${JSON.stringify(`${id}.tmp`)}, String(process.pid));
      renameSync(${JSON.stringify(`${id}.tmp`)}, ${JSON.stringify(id)});
      setInterval(() => {}, 1000);`,
    );
    const controller = new AbortController();
    const playing = new Player({ commands: [command] })
      .play("a", { signal: controller.signal })
      .catch((error: unknown) => error);
    await until(() => existsSync(id));
    controller.abort();
    expect(await playing).toMatchObject({ name: "AbortError" });
    await until(() => {
      try {
        return !process.kill(Number(readFileSync(id, "utf8")), 0);
      } catch {
        return true;
      }
    });
  });

  test("rejects when the player fails", async () => {
    const command = script(
      "failing.mjs",
      `console.error("no sound"); process.exit(3)`,
    );
    const error = await new Player({ commands: [command] })
      .play("a")
      .catch((error: unknown) => error);
    expect(error).toMatchObject({ code: 3, stderr: "no sound\n" });
  });
});

describe("finding a program", () => {
  test("searches the PATH, and ignores folders and other files", () => {
    mkdirSync(path.join(folder, "one", isWindows ? "player.exe" : "player"), {
      recursive: true,
    });
    mkdirSync(path.join(folder, "two"));
    if (!isWindows) symlinkSync(folder, path.join(folder, "two", "player"));
    writeFileSync(path.join(folder, "two", "data"), "");
    const player = install("three/player");
    process.env["PATH"] = ["one", "two", "three"]
      .map((name) => path.join(folder, name))
      .join(path.delimiter);

    expect(findExecutable("player")).toBe(player);
    expect(findExecutable("data")).toBeUndefined();
    expect(() => new Player({ commands: ["missing", "data"] })).toThrow(
      "Couldn't find a suitable audio player",
    );
  });

  test("only uses the current folder when it's asked to", () => {
    const local = install("local");
    process.chdir(folder);
    process.env["PATH"] = ["", path.join(folder, "other")].join(path.delimiter);
    expect(findExecutable("local")).toBeUndefined();
    expect(path.normalize(findExecutable("./local") ?? "")).toBe(local);
  });

  test("accepts paths with spaces in quotes", () => {
    const file = install("my programs/player");
    const player = new Player({ commands: [`"${file}" -x %filepath%`] });
    expect(player.createPlayCommand("a.wav")).toMatch(
      /my programs.player(\.exe)?['"] -x a\.wav$/,
    );
  });

  test.skipIf(isWindows)('follows links before ".."', () => {
    const player = install("real/player");
    install("player");
    mkdirSync(path.join(folder, "real/inner"));
    symlinkSync("real/inner", path.join(folder, "link"));
    process.chdir(folder);
    expect(realpathSync.native(findExecutable("./link/../player") ?? "")).toBe(
      player,
    );
  });

  test.skipIf(!isWindows)("on Windows, only finds .exe and .com files", () => {
    install("batch.cmd");
    install("batch.bat");
    const com = install("old.com");
    const quoted = install("a;b/quoted");
    process.env["PATH"] = `${folder};"${path.join(folder, "a;b")}"`;
    expect(findExecutable("batch")).toBeUndefined();
    expect(findExecutable("batch.cmd")).toBeUndefined();
    expect(findExecutable("old")).toBe(com);
    expect(findExecutable("quoted")).toBe(quoted);
    process.chdir(folder);
    expect(path.normalize(findExecutable(".\\old") ?? "")).toBe(com);
  });
});
