import { accessSync, constants, lstatSync } from "node:fs";
import path from "node:path";

/**
 * Finds the absolute path of a program, the way a shell does. Programs with a
 * folder in their name, like `./player`, are not searched in the `PATH`.
 *
 * On Windows, only `.exe` and `.com` files count, because the others can't be
 * started without a shell.
 */
export function findExecutable(name: string): string | undefined {
  const isWindows = process.platform === "win32";

  const fileNames =
    isWindows && !/\.(exe|com)$/i.test(name)
      ? [`${name}.exe`, `${name}.com`]
      : [name];

  const hasFolder = name.includes("/") || (isWindows && name.includes("\\"));
  const folders = hasFolder
    ? [""]
    : (process.env["PATH"] ?? "")
        .split(path.delimiter)
        .map((folder) => (isWindows ? folder.replaceAll('"', "") : folder))
        .filter(Boolean);

  return folders
    .flatMap((folder) =>
      fileNames.map((fileName) => path.resolve(folder, fileName)),
    )
    .find(isExecutable);
}

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    // Not `stat`, because it can fail for programs from the Microsoft Store.
    return !lstatSync(file).isDirectory();
  } catch {
    return false;
  }
}
