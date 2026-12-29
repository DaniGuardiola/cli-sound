import { accessSync, constants, lstatSync, statSync } from "node:fs";
import path from "node:path";

const isWindows = process.platform === "win32";

/**
 * Finds the absolute path of a program in the `PATH`, or in the current folder
 * if its name includes a folder, like `./player`.
 *
 * On Windows, only `.exe` and `.com` files count, because the others can't be
 * started without a shell.
 */
export function findExecutable(name: string): string | undefined {
  const files =
    isWindows && !/\.(exe|com)$/i.test(name)
      ? [`${name}.exe`, `${name}.com`]
      : [name];

  const hasFolder = name.includes("/") || (isWindows && name.includes("\\"));
  const candidates = hasFolder
    ? files
    : pathFolders().flatMap((folder) =>
        files.map((file) => folder + path.sep + file),
      );

  return (
    candidates
      // Not `path.resolve`, which finds another file if there is a ".." after a link.
      .map((file) =>
        path.isAbsolute(file) ? file : process.cwd() + path.sep + file,
      )
      .find(isExecutable)
  );
}

/** Empty entries mean the current folder, which isn't a safe place to search. */
function pathFolders(): string[] {
  if (!isWindows)
    return (process.env["PATH"] ?? "/usr/bin:/bin").split(":").filter(Boolean);
  // Folders with a semicolon are in quotes.
  // Workers get a copy of the environment where the case of the names matters.
  const [, value] =
    Object.entries(process.env).find(([name]) => /^path$/i.test(name)) ?? [];
  const folders = value?.match(/("[^"]*"|[^;"])+/g) ?? [];
  return folders.map((folder) => folder.replaceAll('"', "")).filter(Boolean);
}

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    // On Windows, `stat` can fail for programs from the Microsoft Store.
    return isWindows ? !lstatSync(file).isDirectory() : statSync(file).isFile();
  } catch {
    return false;
  }
}
