import { existsSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import {
  openGlobalDb,
  getAgentProjects,
  getAgentMembership,
  AgentProject,
} from "./db.js";
import { getProjectTranscriptsDir } from "./paths.js";
import { encrypt, hashUserId } from "./crypto.js";
import { getRepoRoot, getRemoteUrl, hashRepoId, getUserSyncDir, getSyncDir } from "./git.js";

export interface ExportManifest {
  version: 1;
  exportedAt: number;
  repoId: string;
  userId: string;
  sourceFolder: string;
  sourceWorkspaceId: string;
  projects: AgentProject[];
  membership: Record<string, string>;
  conversationIds: string[];
}

export interface ExportResult {
  manifest: ExportManifest;
  transcripts: Record<string, string>;
}

function ensureSyncDirSetup(repoRoot: string): void {
  const syncDir = getSyncDir(repoRoot);
  mkdirSync(join(syncDir, "users"), { recursive: true });

  const gitattributes = join(syncDir, ".gitattributes");
  if (!existsSync(gitattributes)) {
    writeFileSync(gitattributes, "*.enc binary\n");
  }

  const gitignore = join(syncDir, ".gitignore");
  if (!existsSync(gitignore)) {
    writeFileSync(gitignore, "# Encrypted history files are tracked\n");
  }
}

export function exportHistory(
  folderPath: string,
  email: string,
  passphrase: string
): { success: boolean; outputDir?: string; error?: string } {
  const repoRoot = getRepoRoot(folderPath);
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const remoteUrl = getRemoteUrl(repoRoot);
  if (!remoteUrl) {
    return { success: false, error: "No git remote 'origin' found" };
  }

  const db = openGlobalDb();
  const allProjects = getAgentProjects(db);
  const allMembership = getAgentMembership(db);
  db.close();

  const projects = allProjects.filter((p) => {
    const uri = p.workspace?.uri;
    if (!uri) return false;
    return uri.fsPath === folderPath || uri.path === folderPath;
  });

  if (projects.length === 0) {
    return { success: false, error: `No agent history found for ${folderPath}` };
  }

  const projectIds = new Set(projects.map((p) => p.id));
  const membership: Record<string, string> = {};
  const conversationIds: string[] = [];

  for (const [convId, projId] of Object.entries(allMembership)) {
    if (projectIds.has(projId)) {
      membership[convId] = projId;
      conversationIds.push(convId);
    }
  }

  const transcriptsDir = getProjectTranscriptsDir(folderPath);
  const transcripts: Record<string, string> = {};

  if (existsSync(transcriptsDir)) {
    for (const convId of conversationIds) {
      const convDir = join(transcriptsDir, convId);
      const jsonlPath = join(convDir, `${convId}.jsonl`);
      if (existsSync(jsonlPath)) {
        transcripts[convId] = readFileSync(jsonlPath, "utf-8");
      }
    }
  }

  const workspaceId = projects[0]?.workspace.id || "unknown";

  const manifest: ExportManifest = {
    version: 1,
    exportedAt: Date.now(),
    repoId: hashRepoId(remoteUrl),
    userId: hashUserId(email),
    sourceFolder: folderPath,
    sourceWorkspaceId: workspaceId,
    projects,
    membership,
    conversationIds,
  };

  const exportData: ExportResult = { manifest, transcripts };
  const jsonData = JSON.stringify(exportData, null, 2);
  const encrypted = encrypt(jsonData, passphrase);

  ensureSyncDirSetup(repoRoot);

  const userHash = hashUserId(email);
  const outputDir = getUserSyncDir(repoRoot, userHash);
  mkdirSync(outputDir, { recursive: true });

  const outputPath = join(outputDir, "history.enc");
  writeFileSync(outputPath, encrypted);

  const manifestPath = join(outputDir, "manifest.json");
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        version: 1,
        userId: userHash,
        exportedAt: manifest.exportedAt,
        conversationCount: conversationIds.length,
      },
      null,
      2
    )
  );

  return { success: true, outputDir };
}
