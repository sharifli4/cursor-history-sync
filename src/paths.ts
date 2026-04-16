import { homedir, platform } from "os";
import { join } from "path";

export function getCursorPaths() {
  const home = homedir();
  const os = platform();

  if (os === "darwin") {
    return {
      globalStorage: join(home, "Library/Application Support/Cursor/User/globalStorage"),
      workspaceStorage: join(home, "Library/Application Support/Cursor/User/workspaceStorage"),
      projects: join(home, ".cursor/projects"),
    };
  } else if (os === "win32") {
    const appData = process.env.APPDATA || join(home, "AppData/Roaming");
    return {
      globalStorage: join(appData, "Cursor/User/globalStorage"),
      workspaceStorage: join(appData, "Cursor/User/workspaceStorage"),
      projects: join(home, ".cursor/projects"),
    };
  } else {
    return {
      globalStorage: join(home, ".config/Cursor/User/globalStorage"),
      workspaceStorage: join(home, ".config/Cursor/User/workspaceStorage"),
      projects: join(home, ".cursor/projects"),
    };
  }
}

export function getGlobalDbPath(): string {
  return join(getCursorPaths().globalStorage, "state.vscdb");
}

export function pathToProjectSlug(folderPath: string): string {
  return folderPath.replace(/^\//, "").replace(/\//g, "-");
}

export function getProjectTranscriptsDir(folderPath: string): string {
  const slug = pathToProjectSlug(folderPath);
  return join(getCursorPaths().projects, slug, "agent-transcripts");
}
