import { afterAll, describe, setDefaultTimeout, test } from "bun:test";
import assert from "node:assert/strict";
import { execFileSync, execSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseCommandLine,
  replacePlaceholders,
  stringifyCommandLine,
} from "../src/command-line.ts";
import { BUILT_IN_COMMANDS } from "../src/commands.ts";
import { Player } from "../src/index.ts";

const FAKE_PLAYER = fileURLToPath(
  new URL("./print-arguments.mjs", import.meta.url),
);
const NODE_PLAYER = `node "${FAKE_PLAYER}"`;

const directory = mkdtempSync(path.join(tmpdir(), "cli-sound-"));
const marker = path.join(directory, "executed");
afterAll(() => rmSync(directory, { recursive: true }));

setDefaultTimeout(60_000); // some tests start many processes, which is slow on Windows

const HOSTILE_PATHS = [
  "with spaces  twice.wav",
  "it's.wav",
  'double "quotes".wav',
  `ding.wav; touch ${marker}`,
  `ding.wav & touch ${marker}`,
  `ding.wav | touch ${marker}`,
  `$(touch ${marker}).wav`,
  `\`touch ${marker}\`.wav`,
  `'; touch ${marker}; '`,
  `"; touch ${marker}; "`,
  `line\ntouch ${marker}`,
  "$&-$'-$`-$$-$1.wav",
  "%volume%-%filepath%.wav",
  "%PATH%.wav",
  "^caret!.wav",
  "back\\slash\\",
  "*.wav",
  "~/ding.wav",
  "ünïcödé 🔔.wav",
];

const POWERSHELL = process.env["PWSH"] ?? "powershell.exe";
const hasPowerShell =
  spawnSync(POWERSHELL, ["-NoProfile", "-c", "exit 0"]).status === 0;

async function playedArguments(player: Player, filePath: string) {
  return JSON.parse((await player.play(filePath)).stdout) as string[];
}

// Names that start with a symbol get a leading "./", which is the same file.
function withoutDot(args: string[]) {
  assert.equal(args.length, 1);
  return args[0]?.replace(/^\.\//, "");
}

describe("play", () => {
  for (const template of [
    `${NODE_PLAYER} %filepath%`,
    `${NODE_PLAYER} "%filepath%"`,
  ])
    test(`passes any path as a single argument: ${template.slice(
      -12,
    )}`, async () => {
      const player = new Player({ commands: [template] });
      for (const filePath of HOSTILE_PATHS)
        assert.equal(
          withoutDot(await playedArguments(player, filePath)),
          filePath,
        );
      assert.equal(existsSync(marker), false);
    });

  test("keeps paths inside of a larger argument", async () => {
    const player = new Player({
      commands: [`${NODE_PLAYER} --file=%filepath% -v "a=%volume%"`],
      volume: 0.5,
    });
    assert.deepEqual(await playedArguments(player, "a b; c"), [
      "--file=a b; c",
      "-v",
      "a=0.5",
    ]);
  });

  test("does not let a path become an option", async () => {
    const player = new Player({ commands: [`${NODE_PLAYER} %filepath%`] });
    for (const name of [
      "12:30.wav",
      "song: a.wav",
      "subfile,,x:http://a",
      "--script=evil.lua",
      "\u2013Loop",
      "@list",
      ":sout=x",
    ])
      assert.deepEqual(await playedArguments(player, name), [`./${name}`]);
    for (const name of ["a.wav", "/a.wav", "../a.wav", "https://a.b/c.mp3"])
      assert.deepEqual(await playedArguments(player, name), [name]);
  });

  test("quotes custom arguments like a shell", async () => {
    const player = new Player({
      commands: ["node %filepath%"],
      arguments: {
        node: `"${FAKE_PLAYER}" --device="Living Room" --price "5$"`,
      },
    });
    assert.deepEqual(await playedArguments(player, "a.wav"), [
      "--device=Living Room",
      "--price",
      "5$",
      "a.wav",
    ]);
  });

  test("rejects paths that are not strings", async () => {
    const player = new Player({ commands: [`${NODE_PLAYER} %filepath%`] });
    for (const value of [
      ["ding.wav", `; touch ${marker}`],
      { toString: () => `; touch ${marker}` },
      1,
      null,
      undefined,
    ])
      await assert.rejects(player.play(value as unknown as string), TypeError);
    assert.equal(existsSync(marker), false);
  });
});

describe("createPlayCommand", () => {
  test.skipIf(process.platform === "win32")("is safe to run in a shell", () => {
    const player = new Player({ commands: [`${NODE_PLAYER} %filepath%`] });
    for (const filePath of HOSTILE_PATHS) {
      const command = player.createPlayCommand(filePath);
      const output = execFileSync("/bin/sh", ["-c", command], {
        encoding: "utf8",
      });
      assert.equal(withoutDot(JSON.parse(output) as string[]), filePath);
    }
    assert.equal(existsSync(marker), false);
  });

  test.skipIf(process.platform !== "win32")("is safe to run in cmd.exe", () => {
    const player = new Player({ commands: [`${NODE_PLAYER} %filepath%`] });
    for (const filePath of HOSTILE_PATHS.filter(
      (filePath) => !filePath.includes("\n"),
    )) {
      const output = execSync(player.createPlayCommand(filePath), {
        encoding: "utf8",
      });
      assert.equal(withoutDot(JSON.parse(output) as string[]), filePath);
    }
    assert.equal(existsSync(marker), false);
  });

  test("quotes for cmd.exe on Windows", () => {
    const quote = (arg: string) => stringifyCommandLine([arg], "win32");
    assert.equal(stringifyCommandLine(["*.wav"], "linux"), "'*.wav'");
    assert.equal(quote("C:\\ding.wav"), "C:\\ding.wav");
    assert.equal(quote("C:\\my sounds\\"), '"C:\\my sounds\\\\"');
    assert.equal(quote("a & calc.wav"), '"a & calc.wav"');
    assert.equal(quote("%A:b=&c%"), '^"^%^A^:^b^=^&^c^%^"');
    assert.equal(quote('a" & b'), '^"^a^\\^"^ ^&^ ^b^"');
    assert.throws(() => quote("a\ncalc"), /Line breaks/);
  });
});

describe("command templates", () => {
  test("every default command parses on every platform", () => {
    const values = { filepath: "it's & a.wav", volume: 1 };
    for (const platform of ["linux", "darwin", "win32"] as const)
      for (const command of BUILT_IN_COMMANDS.keys()) {
        const args = replacePlaceholders(
          parseCommandLine(command, platform),
          values,
        );
        assert.match(args.at(-1)!, /it''?s & a\.wav/);
      }
  });

  test("follow the quoting rules of each platform", () => {
    assert.deepEqual(
      parseCommandLine(`a 'b "c' "d \\" 'e" f\\ g ""`, "linux"),
      ["a", 'b "c', `d " 'e`, "f g", ""],
    );
    assert.deepEqual(
      parseCommandLine(`a 'b c' "d \\" e" C:\\x\\ "C:\\y z\\\\" ^&`, "win32"),
      ["a", "'b", "c'", 'd " e', "C:\\x\\", "C:\\y z\\", "&"],
    );
  });

  test("reject shell syntax", () => {
    for (const command of [
      "play %filepath% | tee log",
      "play %filepath% && echo done",
      "play %filepath%; echo done",
      "play %filepath% > log",
      'play --dir "$HOME" %filepath%',
      "play `pwd`/%filepath%",
      "play ~/%filepath%",
      "play --preset *.preset %filepath%",
      "play '%filepath%",
    ])
      assert.throws(() => parseCommandLine(command, "linux"));
    for (const command of [
      "play %filepath% & x",
      "play %TEMP% %filepath%",
      "play %ProgramFiles(x86)% %filepath%",
    ])
      assert.throws(() => parseCommandLine(command, "win32"));
    assert.throws(() => new Player({ commands: ["node %filepath% | tee"] }));
    assert.deepEqual(parseCommandLine("a\u00a0b", "linux"), ["a\u00a0b"]);
  });

  test("reject paths inside of shell code", () => {
    const values = { filepath: "a", volume: 1 };
    for (const args of [
      ["sh", "-c", "play %filepath%"],
      ["/bin/bash", "-lc", "play '%filepath%'"],
      ["cmd.exe", "/c", "play", "%filepath%"],
      ["powershell.exe", "-c", "play %filepath%"],
      ["pwsh", "-Command", "play", "%filepath%"],
      ["pwsh", "-c", "play \"'%filepath%'\""],
      ["pwsh", "-c", "play 'a'%filepath%'b'"],
      ["pwsh", "--command", "./play.ps1", "-File", "%filepath%"],
      ["pwsh", "-c", "./play.ps1", "-File", "%filepath%"],
      ["env", "bash", "-c", "play '%filepath%'"],
      ["bash", "-c", "--", "play '%filepath%'"],
      ["bash", "-c", "-o", "pipefail", "%filepath%"],
      ["bash", "-c", "-e", "%filepath%"],
      ["fish", "--command", "play '%filepath%'"],
      ["play", "|sox %filepath% -p"],
      ["tcsh", "-c", "play '%filepath%'"],
      ["bash", "-O", "extglob", "-c", "-e", "%filepath%"],
      ["cmd", "/c", "powershell", "-c", "play '%filepath%'"],
    ])
      assert.throws(() => replacePlaceholders(args, values));
    assert.deepEqual(
      replacePlaceholders(["sh", "-c", 'play "$1"', "sh", "%filepath%"], {
        filepath: "a; b",
        volume: 1,
      }),
      ["sh", "-c", 'play "$1"', "sh", "a; b"],
    );
    assert.deepEqual(
      replacePlaceholders(
        ["pwsh", "-nop", "-File", "play.ps1", "-Channel", "Left", "%filepath%"],
        { filepath: "it's", volume: 1 },
      ),
      ["pwsh", "-nop", "-File", "play.ps1", "-Channel", "Left", "it's"],
    );
  });

  test("do not let SoX run commands", () => {
    const templates = [
      ["play", "%filepath%"],
      ["sh", "-c", 'play "$1" | cat', "sh", "%filepath%"],
      ["pwsh", "-c", "& play '%filepath%'"],
    ];
    for (const template of templates) {
      const play = (filepath: string) =>
        replacePlaceholders(template, { filepath, volume: 1 }, "linux").at(-1)!;
      assert.ok(play("|id").includes("./|id"));
      assert.ok(play("\\|id").includes("./\\|id"));
      assert.ok(play("HTTP:$(id)").includes("./HTTP:$(id)"));
      assert.ok(
        play('ftp://a/$(id)`id`"\\ %A:b%').includes(
          "ftp://a/%24(id)%60id%60%22%5C%20%25A:b%25",
        ),
      );
      assert.ok(play("https://a/b?c=%20d").includes("https://a/b?c=%20d"));
      for (const playlist of [
        "a.m3u",
        "/a.PLS",
        "http://a/b.m3u",
        "a.m3u?",
        "http://a/b.pls?c?d",
      ])
        assert.throws(() => play(playlist), /Playlists/);
    }
    assert.deepEqual(
      replacePlaceholders(["mpv", "%filepath%"], {
        filepath: "a.m3u",
        volume: 1,
      }),
      ["mpv", "a.m3u"],
    );
  });

  test("keep Windows paths", () => {
    for (const filepath of ["C:\\a b.wav", "C:/a.wav", "\\\\server\\a.wav"])
      assert.deepEqual(
        replacePlaceholders(
          ["mpv", "%filepath%"],
          { filepath, volume: 1 },
          "win32",
        ),
        ["mpv", filepath],
      );
  });

  test.skipIf(!hasPowerShell && process.platform !== "win32")(
    "escape paths in PowerShell strings",
    () => {
      const paths = HOSTILE_PATHS.concat(
        ["'", "\u2018", "\u2019", "\u201a", "\u201b"].map(
          (quote) => `a${quote}); New-Item '${marker}'; (${quote}b`,
        ),
      );
      const [, ...args] = parseCommandLine(
        `pwsh -NoProfile -c "[Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('%filepath%')))"`,
      );
      for (const filepath of paths) {
        const [, ...finalArgs] = replacePlaceholders(["pwsh", ...args], {
          filepath,
          volume: 1,
        });
        const output = execFileSync(POWERSHELL, finalArgs, {
          encoding: "utf8",
        });
        const received = Buffer.from(output, "base64").toString("utf8");
        assert.equal(withoutDot([received]), filepath);
      }
      assert.equal(existsSync(marker), false);
    },
  );
});
