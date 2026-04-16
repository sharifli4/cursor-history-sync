import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";
import { platform } from "os";
import { getRepoRoot, getSyncDir } from "./git.js";

export interface SyncConfig {
  email: string;
  passphraseInKeyring?: boolean;
}

export function getConfigPath(repoRoot: string): string {
  return join(getSyncDir(repoRoot), "config.json");
}

export function loadConfig(repoPath?: string): SyncConfig | null {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) return null;

  const configPath = getConfigPath(repoRoot);
  if (!existsSync(configPath)) return null;

  try {
    return JSON.parse(readFileSync(configPath, "utf-8"));
  } catch {
    return null;
  }
}

export function saveConfig(config: SyncConfig, repoPath?: string): boolean {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) return false;

  const syncDir = getSyncDir(repoRoot);
  mkdirSync(syncDir, { recursive: true });

  const configPath = getConfigPath(repoRoot);
  writeFileSync(configPath, JSON.stringify(config, null, 2));
  return true;
}

export function storePassphrase(email: string, passphrase: string): boolean {
  const os = platform();

  try {
    if (os === "linux") {
      execSync(
        `echo -n "${passphrase}" | secret-tool store --label="cursor-sync" service cursor-sync account "${email}"`,
        { stdio: "pipe" }
      );
      return true;
    } else if (os === "darwin") {
      execSync(
        `security add-generic-password -s cursor-sync -a "${email}" -w "${passphrase}" -U`,
        { stdio: "pipe" }
      );
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function getPassphrase(email: string): string | null {
  const os = platform();

  try {
    if (os === "linux") {
      return execSync(`secret-tool lookup service cursor-sync account "${email}"`, {
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
    } else if (os === "darwin") {
      return execSync(`security find-generic-password -s cursor-sync -a "${email}" -w`, {
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
    }
  } catch {
    return null;
  }
  return null;
}

export function deletePassphrase(email: string): boolean {
  const os = platform();

  try {
    if (os === "linux") {
      execSync(`secret-tool clear service cursor-sync account "${email}"`, { stdio: "pipe" });
      return true;
    } else if (os === "darwin") {
      execSync(`security delete-generic-password -s cursor-sync -a "${email}"`, { stdio: "pipe" });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
