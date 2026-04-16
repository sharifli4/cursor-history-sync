import { existsSync, mkdirSync, writeFileSync, readFileSync, chmodSync, unlinkSync } from "fs";
import { join } from "path";
import { getRepoRoot } from "./git.js";

const PRE_PUSH_HOOK = `#!/bin/sh
# cursor-history-sync: auto-sync agent history before push

# Check if cursor-sync is available
if ! command -v cursor-sync &> /dev/null; then
  echo "[cursor-sync] CLI not found, skipping history sync"
  exit 0
fi

# Check if config exists
CONFIG_FILE=".cursor-sync/config.json"
if [ ! -f "$CONFIG_FILE" ]; then
  exit 0
fi

# Read email from config
EMAIL=$(grep -o '"email"[[:space:]]*:[[:space:]]*"[^"]*"' "$CONFIG_FILE" | sed 's/.*"\\([^"]*\\)"$/\\1/')
if [ -z "$EMAIL" ]; then
  echo "[cursor-sync] No email configured, skipping"
  exit 0
fi

# Check for passphrase in environment or keyring
if [ -z "$CURSOR_SYNC_PASSPHRASE" ]; then
  # Try to get from system keyring (secret-tool on Linux, security on macOS)
  if command -v secret-tool &> /dev/null; then
    CURSOR_SYNC_PASSPHRASE=$(secret-tool lookup service cursor-sync account "$EMAIL" 2>/dev/null || true)
  elif command -v security &> /dev/null; then
    CURSOR_SYNC_PASSPHRASE=$(security find-generic-password -s cursor-sync -a "$EMAIL" -w 2>/dev/null || true)
  fi
fi

if [ -z "$CURSOR_SYNC_PASSPHRASE" ]; then
  echo "[cursor-sync] No passphrase found (set CURSOR_SYNC_PASSPHRASE or run 'cursor-sync configure')"
  exit 0
fi

echo "[cursor-sync] Syncing agent history..."
cursor-sync push --email "$EMAIL" --passphrase "$CURSOR_SYNC_PASSPHRASE" --silent

# Stage and amend if there are changes (only if not empty push)
if [ -d ".cursor-sync" ] && [ -n "$(git status --porcelain .cursor-sync)" ]; then
  git add .cursor-sync
  # Create a separate commit for sync data
  git commit -m "chore: sync cursor agent history" --no-verify 2>/dev/null || true
fi

exit 0
`;

export function installHook(repoPath?: string): { success: boolean; error?: string } {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const hooksDir = join(repoRoot, ".git", "hooks");
  if (!existsSync(hooksDir)) {
    mkdirSync(hooksDir, { recursive: true });
  }

  const hookPath = join(hooksDir, "pre-push");
  
  // Check if hook already exists
  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf-8");
    if (existing.includes("cursor-history-sync")) {
      return { success: true }; // Already installed
    }
    // Append to existing hook
    writeFileSync(hookPath, existing + "\n\n" + PRE_PUSH_HOOK);
  } else {
    writeFileSync(hookPath, PRE_PUSH_HOOK);
  }

  chmodSync(hookPath, 0o755);
  return { success: true };
}

export function uninstallHook(repoPath?: string): { success: boolean; error?: string } {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const hookPath = join(repoRoot, ".git", "hooks", "pre-push");
  
  if (!existsSync(hookPath)) {
    return { success: true }; // Nothing to remove
  }

  const content = readFileSync(hookPath, "utf-8");
  if (!content.includes("cursor-history-sync")) {
    return { success: true }; // Our hook isn't there
  }

  // Remove our section
  const lines = content.split("\n");
  const filtered: string[] = [];
  let inOurSection = false;

  for (const line of lines) {
    if (line.includes("cursor-history-sync: auto-sync")) {
      inOurSection = true;
      continue;
    }
    if (inOurSection && line === "exit 0") {
      inOurSection = false;
      continue;
    }
    if (!inOurSection) {
      filtered.push(line);
    }
  }

  const newContent = filtered.join("\n").trim();
  if (newContent === "" || newContent === "#!/bin/sh") {
    unlinkSync(hookPath);
  } else {
    writeFileSync(hookPath, newContent);
  }

  return { success: true };
}

const POST_MERGE_HOOK = `#!/bin/sh
# cursor-history-sync: remind to pull history after merge

# Check if sync data exists
if [ -d ".cursor-sync/users" ]; then
  echo ""
  echo "[cursor-sync] Sync data found. Run 'cursor-sync pull' to import agent history."
  echo "              (Close Cursor first, then restart after pull)"
fi
`;

export function installPostMergeHook(repoPath?: string): { success: boolean; error?: string } {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const hooksDir = join(repoRoot, ".git", "hooks");
  if (!existsSync(hooksDir)) {
    mkdirSync(hooksDir, { recursive: true });
  }

  const hookPath = join(hooksDir, "post-merge");

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf-8");
    if (existing.includes("cursor-history-sync")) {
      return { success: true };
    }
    writeFileSync(hookPath, existing + "\n\n" + POST_MERGE_HOOK);
  } else {
    writeFileSync(hookPath, POST_MERGE_HOOK);
  }

  chmodSync(hookPath, 0o755);
  return { success: true };
}

export function uninstallPostMergeHook(repoPath?: string): { success: boolean; error?: string } {
  const repoRoot = getRepoRoot(repoPath || process.cwd());
  if (!repoRoot) {
    return { success: false, error: "Not inside a git repository" };
  }

  const hookPath = join(repoRoot, ".git", "hooks", "post-merge");

  if (!existsSync(hookPath)) {
    return { success: true };
  }

  const content = readFileSync(hookPath, "utf-8");
  if (!content.includes("cursor-history-sync")) {
    return { success: true };
  }

  const lines = content.split("\n");
  const filtered: string[] = [];
  let inOurSection = false;

  for (const line of lines) {
    if (line.includes("cursor-history-sync: remind")) {
      inOurSection = true;
      continue;
    }
    if (inOurSection && line === "fi") {
      inOurSection = false;
      continue;
    }
    if (!inOurSection) {
      filtered.push(line);
    }
  }

  const newContent = filtered.join("\n").trim();
  if (newContent === "" || newContent === "#!/bin/sh") {
    unlinkSync(hookPath);
  } else {
    writeFileSync(hookPath, newContent);
  }

  return { success: true };
}
