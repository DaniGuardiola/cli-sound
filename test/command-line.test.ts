import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  parseCommandLine,
  replacePlaceholders,
  stringifyCommandLine,
} from "../src/command-line.js";
import { DEFAULT_COMMANDS } from "../src/commands.js";
import { Player } from "../src/index.js";

const FAKE_PLAYER = fileURLToPath(
  new URL("./print-arguments.mjs", import.meta.url),
);
const NODE_PLAYER = `node "${FAKE_PLAYER}"`;

const directory = mkdtempSync(path.join(tmpdir(), "cli-sound-"));
const marker = path.join(directory, "executed");
after(() => rmSync(directory, { recursive: true }));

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

async function playedArguments(player: Player, filePath: string) {
  return JSON.parse((await player.play(filePath)).stdout);
}

// Names that start with a symbol get a leading "./", which is the same file.
function withoutDot([filePath]: string[]) {
  return filePath.replace(/^\.\//, "");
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
    for (const name of ["--script=evil.lua", "\u2013Loop", "@list", ":sout=x"])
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
  test(
    "is safe to run in a shell",
    { skip: process.platform === "win32" },
    () => {
      const player = new Player({ commands: [`${NODE_PLAYER} %filepath%`] });
      for (const filePath of HOSTILE_PATHS) {
        const command = player.createPlayCommand(filePath);
        const output = execFileSync("/bin/sh", ["-c", command], {
          encoding: "utf8",
        });
        assert.equal(withoutDot(JSON.parse(output)), filePath);
      }
      assert.equal(existsSync(marker), false);
    },
  );

  test("quotes for cmd.exe on Windows", () => {
    const quote = (arg: string) => stringifyCommandLine([arg], "win32");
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
      for (const command of DEFAULT_COMMANDS) {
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
      }),
      ["sh", "-c", 'play "$1"', "sh", "./a; b"],
    );
    assert.deepEqual(
      replacePlaceholders(
        ["pwsh", "-nop", "-File", "play.ps1", "-Channel", "Left", "%filepath%"],
        { filepath: "it's" },
      ),
      ["pwsh", "-nop", "-File", "play.ps1", "-Channel", "Left", "it's"],
    );
  });

  describe("with SoX", () => {
    const play = (
      filepath: string,
      platform: NodeJS.Platform = "linux",
      template = ["play", "%filepath%"],
    ) => replacePlaceholders(template, { filepath }, platform).at(-1)!;

    test("read any name as one file", () => {
      for (const [name, expected] of [
        ["a b's.wav", "./a b's.wav"],
        ["ünïcödé.wav", "./ünïcödé.wav"],
        ["../a.wav", "../a.wav"],
        ["/a [1].wav", "/a \\[1\\].wav"],
        ["h*.wav", "./h\\*.wav"],
        ["h[t]?{a,b}\\", "./h\\[t\\]\\?\\{a,b\\}\\\\"],
        ["~/a.wav", "./~/a.wav"],
        ["reverb", "./reverb"],
        ["|id", "./|id"],
        ["http:$(id)", "./http:$(id)"],
        ["c:h*", "./c:h\\*"],
      ] as const)
        assert.equal(play(name), expected);

      assert.equal(
        play("/a [1].wav", "linux", ["play", "--no-glob", "%filepath%"]),
        "/a [1].wav",
      );
    });

    test("reject URLs and playlists", () => {
      for (const url of ["http://a/b.wav", "HTTPS://a/?b", "ftp://a/b.m3u"])
        assert.throws(() => play(url), /URLs/);
      assert.throws(
        () => play("a", "linux", ["play", "http://a/%filepath%"]),
        /URLs/,
      );
      for (const playlist of ["a.m3u", "/a.PLS", "a.m3u?x", "a.pls?"])
        for (const options of [[], ["--no-glob"]])
          assert.throws(
            () => play(playlist, "linux", ["play", ...options, "%filepath%"]),
            /Playlists/,
          );
      assert.equal(play("a.m3u", "linux", ["mpv", "%filepath%"]), "a.m3u");
      assert.equal(play("h*.wav", "linux", ["mpv", "%filepath%"]), "h*.wav");
    });

    test("only accept plain names on Windows", () => {
      for (const name of ["C:\\a [1].wav", "\\\\?\\C:\\a.wav", "..\\a.wav"])
        assert.equal(play(name, "win32"), name);
      assert.equal(play("reverb", "win32"), "./reverb");
      for (const name of [
        "h*",
        "h?",
        'h"',
        "h<",
        "h>",
        "h|",
        "h\uff0a",
        "\u02ba",
        "a\tb",
        "a\nb",
        "A~1.WAV",
      ])
        assert.throws(() => play(`C:\\${name}`, "win32"), /On Windows/);
      for (const name of ["D:a.wav", "C:A~1.WAV", "A~1.WAV"])
        assert.throws(() => play(name, "win32"), /On Windows/);
      assert.equal(play("C:\\A~1\\a.wav", "win32"), "C:\\A~1\\a.wav");
    });

    test("recognize it in other commands", () => {
      for (const template of [
        ["/usr/bin/sox", "%filepath%"],
        ["sox_ng", "%filepath%"],
        ["C:\\audio\\play.exe", "%filepath%"],
        ["PLAY.EXE", "%filepath%"],
        ["sh", "-c", 'play "$1" | cat', "sh", "%filepath%"],
        ["sh", "-c", '"play" "$1"', "sh", "%filepath%"],
        ["sh", "-c", '$(command -v play) "$1"', "sh", "%filepath%"],
        ["pwsh", "-c", "& 'C:\\audio\\play.exe' '%filepath%'"],
      ]) {
        assert.ok(play("h*", "linux", template).includes("./h\\*"));
        assert.throws(() => play("http://a", "linux", template), /URLs/);
      }
      for (const program of [
        "playback",
        "my-play",
        "play-sound",
        "soxr",
        "/a/play/mpv",
        "C:\\sox\\b.exe",
      ])
        assert.equal(play("h*", "linux", [program, "%filepath%"]), "h*");
    });
  });

  test("keep Windows paths", () => {
    for (const filepath of ["C:\\a b.wav", "C:/a.wav", "\\\\server\\a.wav"])
      assert.deepEqual(
        replacePlaceholders(["mpv", "%filepath%"], { filepath }, "win32"),
        ["mpv", filepath],
      );
  });

  test("escape paths in PowerShell strings", (t) => {
    const program = process.env.PWSH ?? "powershell.exe";
    try {
      execFileSync(program, ["-NoProfile", "-c", "exit 0"]);
    } catch {
      return t.skip("PowerShell is not available");
    }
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
      });
      const output = execFileSync(program, finalArgs, { encoding: "utf8" });
      const received = Buffer.from(output, "base64").toString("utf8");
      assert.equal(withoutDot([received]), filepath);
    }
    assert.equal(existsSync(marker), false);
  });
});
