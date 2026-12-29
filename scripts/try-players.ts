// Plays a sound with every built-in command that is installed: bun run test:players
import path from "node:path";

import { BUILT_IN_COMMANDS } from "../src/commands.ts";
import { Player } from "../src/index.ts";

const file = path.join(import.meta.dir, "test.mp3");
const volume = Number(process.env["VOLUME"] ?? 0.7);

for (const command of BUILT_IN_COMMANDS.keys()) {
  const name = command.split(" ", 1)[0];
  try {
    const player = new Player({ commands: [command] });
    console.log(`${name}: ${player.createPlayCommand(file, { volume })}`);
    await player.play(file, { volume });
    console.log("  played");
  } catch (error) {
    console.log(`${name}: ${String(error)}`);
  }
}
