import Database from "better-sqlite3";
import { existsSync } from "fs";
import { getGlobalDbPath, getCursorPaths } from "./paths.js";
import { join } from "path";

export interface AgentProject {
  id: string;
  name: string;
  workspace: {
    id: string;
    uri: {
      fsPath: string;
      path: string;
      scheme: string;
    };
  };
  createdAt: number;
  lastUpdatedAt: number;
  isArchived: boolean;
}

export interface WorkspaceInfo {
  id: string;
  folder: string;
}

export function openGlobalDb(): Database.Database {
  const dbPath = getGlobalDbPath();
  if (!existsSync(dbPath)) {
    throw new Error(`Cursor global DB not found at ${dbPath}`);
  }
  return new Database(dbPath, { readonly: true });
}

export function openGlobalDbWritable(): Database.Database {
  const dbPath = getGlobalDbPath();
  if (!existsSync(dbPath)) {
    throw new Error(`Cursor global DB not found at ${dbPath}`);
  }
  return new Database(dbPath);
}

export function getAgentProjects(db: Database.Database): AgentProject[] {
  const row = db
    .prepare("SELECT value FROM ItemTable WHERE key = ?")
    .get("glass.localAgentProjects.v1") as { value: string } | undefined;

  if (!row) return [];
  return JSON.parse(row.value) as AgentProject[];
}

export function getAgentMembership(db: Database.Database): Record<string, string> {
  const row = db
    .prepare("SELECT value FROM ItemTable WHERE key = ?")
    .get("glass.localAgentProjectMembership.v1") as { value: string } | undefined;

  if (!row) return {};
  return JSON.parse(row.value) as Record<string, string>;
}

export function setAgentProjects(db: Database.Database, projects: AgentProject[]): void {
  db.prepare("UPDATE ItemTable SET value = ? WHERE key = ?").run(
    JSON.stringify(projects),
    "glass.localAgentProjects.v1"
  );
}

export function setAgentMembership(db: Database.Database, membership: Record<string, string>): void {
  db.prepare("UPDATE ItemTable SET value = ? WHERE key = ?").run(
    JSON.stringify(membership),
    "glass.localAgentProjectMembership.v1"
  );
}

import { readdirSync, readFileSync } from "fs";

export function findWorkspaceByFolder(folderPath: string): WorkspaceInfo | null {
  const { workspaceStorage } = getCursorPaths();

  try {
    const dirs = readdirSync(workspaceStorage);
    for (const dir of dirs) {
      const wsJsonPath = join(workspaceStorage, dir, "workspace.json");
      if (existsSync(wsJsonPath)) {
        const content = JSON.parse(readFileSync(wsJsonPath, "utf-8"));
        const folder = content.folder?.replace("file://", "") || "";
        if (folder === folderPath) {
          return { id: dir, folder };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getAllWorkspaces(): WorkspaceInfo[] {
  const { workspaceStorage } = getCursorPaths();
  const result: WorkspaceInfo[] = [];

  try {
    const dirs = readdirSync(workspaceStorage);
    for (const dir of dirs) {
      const wsJsonPath = join(workspaceStorage, dir, "workspace.json");
      if (existsSync(wsJsonPath)) {
        const content = JSON.parse(readFileSync(wsJsonPath, "utf-8"));
        const folder = content.folder?.replace("file://", "") || "";
        if (folder) {
          result.push({ id: dir, folder });
        }
      }
    }
  } catch {
    return result;
  }
  return result;
}
