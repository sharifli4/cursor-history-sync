import { execSync } from "child_process";
import { existsSync } from "fs";
import { join } from "path";

export function getRepoRoot(cwd: string = process.cwd()): string | null {
  try {
    const result = execSync("git rev-parse --show-toplevel", {
      cwd,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return result.trim();
  } catch {
    return null;
  }
}

export function getRemoteUrl(repoRoot: string): string | null {
  try {
    const result = execSync("git remote get-url origin", {
      cwd: repoRoot,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return result.trim();
  } catch {
    return null;
  }
}

import { createHash } from "crypto";

export function hashRepoId(remoteUrl: string): string {
  const normalized = remoteUrl
    .replace(/\.git$/, "")
    .replace(/^git@github\.com:/, "github.com/")
    .replace(/^https?:\/\//, "")
    .toLowerCase();
  return createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

export function getSyncDir(repoRoot: string): string {
  return join(repoRoot, ".cursor-sync");
}

export function getUserSyncDir(repoRoot: string, userHash: string): string {
  return join(getSyncDir(repoRoot), "users", userHash);
}

export function commitSyncFiles(repoRoot: string, message: string): void {
  const syncDir = getSyncDir(repoRoot);
  if (!existsSync(syncDir)) return;

  try {
    execSync(`git add "${syncDir}"`, { cwd: repoRoot, stdio: "pipe" });
    execSync(`git commit -m "${message}"`, { cwd: repoRoot, stdio: "pipe" });
  } catch {
    // No changes to commit or other git error
  }
}
