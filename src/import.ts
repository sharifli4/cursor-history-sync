import { existsSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import {
  openGlobalDb,
  openGlobalDbWritable,
  getAgentProjects,
  getAgentMembership,
  setAgentProjects,
  setAgentMembership,
  findWorkspaceByFolder,
  AgentProject,
} from "./db.js";
import { pathToProjectSlug, getCursorPaths } from "./paths.js";
import { decrypt, hashUserId } from "./crypto.js";
import { getRepoRoot, getUserSyncDir } from "./git.js";
import { ExportResult, ExportManifest } from "./export.js";

export function importHistory(
  targetFolder: string,
  email: string,
  passphrase: string
): { success: boolean; imported?: number; error?: string } {
  const repoRoot = getRepoRoot(targetFolder);
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const userHash = hashUserId(email);
  const syncDir = getUserSyncDir(repoRoot, userHash);
  const encryptedPath = join(syncDir, "history.enc");

  if (!existsSync(encryptedPath)) {
    return { success: false, error: `No sync data found for user at ${syncDir}` };
  }

  const encryptedData = readFileSync(encryptedPath);
  let exportData: ExportResult;

  try {
    const decrypted = decrypt(encryptedData, passphrase);
    exportData = JSON.parse(decrypted) as ExportResult;
  } catch (e) {
    return { success: false, error: "Failed to decrypt - wrong passphrase?" };
  }

  const { manifest, transcripts } = exportData;

  const localWorkspace = findWorkspaceByFolder(targetFolder);
  if (!localWorkspace) {
    return {
      success: false,
      error: `No Cursor workspace found for ${targetFolder}. Open the folder in Cursor first.`,
    };
  }

  const remappedProjects: AgentProject[] = manifest.projects.map((p) => ({
    ...p,
    workspace: {
      ...p.workspace,
      id: localWorkspace.id,
      uri: {
        ...p.workspace.uri,
        fsPath: targetFolder,
        path: targetFolder,
        external: `file://${targetFolder}`,
      },
    },
  }));

  const db = openGlobalDbWritable();

  try {
    const existingProjects = getAgentProjects(db);
    const existingMembership = getAgentMembership(db);

    const existingProjectIds = new Set(existingProjects.map((p) => p.id));
    const newProjects = remappedProjects.filter((p) => !existingProjectIds.has(p.id));

    const mergedProjects = [...existingProjects, ...newProjects];
    const mergedMembership = { ...existingMembership, ...manifest.membership };

    setAgentProjects(db, mergedProjects);
    setAgentMembership(db, mergedMembership);

    const targetSlug = pathToProjectSlug(targetFolder);
    const transcriptsDir = join(getCursorPaths().projects, targetSlug, "agent-transcripts");

    let importedCount = 0;
    for (const [convId, content] of Object.entries(transcripts)) {
      const convDir = join(transcriptsDir, convId);
      mkdirSync(convDir, { recursive: true });
      const jsonlPath = join(convDir, `${convId}.jsonl`);
      if (!existsSync(jsonlPath)) {
        writeFileSync(jsonlPath, content);
        importedCount++;
      }
    }

    db.close();
    return { success: true, imported: importedCount };
  } catch (e) {
    db.close();
    return { success: false, error: `Database error: ${e}` };
  }
}
