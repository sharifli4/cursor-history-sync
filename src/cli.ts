#!/usr/bin/env node

import { program } from "commander";
import { resolve } from "path";
import { existsSync } from "fs";
import { createInterface } from "readline";
import { exportHistory } from "./export.js";
import { importHistory } from "./import.js";
import { commitSyncFiles, getRepoRoot } from "./git.js";
import { installHook, uninstallHook, installPostMergeHook, uninstallPostMergeHook } from "./hooks.js";
import { loadConfig, saveConfig, storePassphrase, getPassphrase } from "./config.js";

function prompt(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (hidden && process.stdin.isTTY) {
      process.stdout.write(question);
      let input = "";

      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding("utf8");

      const onData = (char: string) => {
        if (char === "\n" || char === "\r") {
          process.stdin.setRawMode(false);
          process.stdin.removeListener("data", onData);
          process.stdout.write("\n");
          rl.close();
          resolve(input);
        } else if (char === "\u0003") {
          process.exit();
        } else if (char === "\u007F") {
          input = input.slice(0, -1);
        } else {
          input += char;
        }
      };

      process.stdin.on("data", onData);
    } else {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
    }
  });
}

async function getCredentials(
  emailOpt?: string,
  passphraseOpt?: string,
  silent = false
): Promise<{ email: string; passphrase: string }> {
  const config = loadConfig();
  
  let email = emailOpt || config?.email;
  if (!email && !silent) {
    email = await prompt("Email: ");
  }

  if (!email) {
    if (!silent) console.error("Email is required");
    process.exit(1);
  }

  let passphrase = passphraseOpt || process.env.CURSOR_SYNC_PASSPHRASE || getPassphrase(email);
  if (!passphrase && !silent) {
    passphrase = await prompt("Passphrase: ", true);
  }

  if (!passphrase) {
    if (!silent) console.error("Passphrase is required");
    process.exit(1);
  }

  return { email, passphrase };
}

program
  .name("cursor-sync")
  .description("Sync Cursor agent history across machines")
  .version("0.1.0");

program
  .command("configure")
  .description("Configure sync for this repo (email + passphrase in keyring)")
  .option("-e, --email <email>", "Your email")
  .action(async (options) => {
    const repoRoot = getRepoRoot(process.cwd());
    if (!repoRoot) {
      console.error("Not inside a git repository");
      process.exit(1);
    }

    const email = options.email || (await prompt("Email: "));
    if (!email) {
      console.error("Email is required");
      process.exit(1);
    }

    const passphrase = await prompt("Passphrase (will be stored in system keyring): ", true);
    if (!passphrase) {
      console.error("Passphrase is required");
      process.exit(1);
    }

    // Save config
    saveConfig({ email, passphraseInKeyring: true });
    console.log("Config saved to .cursor-sync/config.json");

    // Store passphrase in keyring
    const stored = storePassphrase(email, passphrase);
    if (stored) {
      console.log("Passphrase stored in system keyring");
    } else {
      console.log("Could not store in keyring - you'll need to set CURSOR_SYNC_PASSPHRASE env var");
    }

    // Install hooks
    const prePushResult = installHook();
    if (prePushResult.success) {
      console.log("Pre-push hook installed (auto-sync on push)");
    } else {
      console.error(`Failed to install pre-push hook: ${prePushResult.error}`);
    }

    const postMergeResult = installPostMergeHook();
    if (postMergeResult.success) {
      console.log("Post-merge hook installed (reminder on pull)");
    } else {
      console.error(`Failed to install post-merge hook: ${postMergeResult.error}`);
    }

    console.log("\nSetup complete! Your history will sync automatically on git push.");
    console.log("Run 'cursor-sync push' now to do an initial sync.");
  });

program
  .command("push")
  .description("Export and save agent history to .cursor-sync/ in the repo")
  .option("-p, --path <path>", "Project path (default: current directory)")
  .option("-e, --email <email>", "Your email (used as user identifier)")
  .option("--passphrase <passphrase>", "Encryption passphrase")
  .option("--commit", "Commit changes to git after push")
  .option("--silent", "Suppress output (for hooks)")
  .action(async (options) => {
    const folderPath = resolve(options.path || process.cwd());
    const silent = options.silent;

    if (!existsSync(folderPath)) {
      if (!silent) console.error(`Path does not exist: ${folderPath}`);
      process.exit(1);
    }

    const { email, passphrase } = await getCredentials(options.email, options.passphrase, silent);

    if (!silent) console.log(`Exporting history from: ${folderPath}`);
    const result = exportHistory(folderPath, email, passphrase);

    if (!result.success) {
      if (!silent) console.error(`Export failed: ${result.error}`);
      process.exit(1);
    }

    if (!silent) {
      console.log(`History exported to: ${result.outputDir}`);

      if (options.commit) {
        const repoRoot = getRepoRoot(folderPath);
        if (repoRoot) {
          commitSyncFiles(repoRoot, "chore: sync cursor agent history");
          console.log("Changes committed to git");
        }
      }

      const config = loadConfig(folderPath);
      if (!config) {
        console.log("\nTip: Run 'cursor-sync configure' to enable auto-sync on git push");
      }
    }
  });

program
  .command("pull")
  .description("Import agent history from .cursor-sync/ in the repo")
  .option("-p, --path <path>", "Project path (default: current directory)")
  .option("-e, --email <email>", "Your email (used as user identifier)")
  .option("--passphrase <passphrase>", "Encryption passphrase")
  .action(async (options) => {
    const folderPath = resolve(options.path || process.cwd());

    if (!existsSync(folderPath)) {
      console.error(`Path does not exist: ${folderPath}`);
      process.exit(1);
    }

    const { email, passphrase } = await getCredentials(options.email, options.passphrase);

    console.log(`Importing history to: ${folderPath}`);
    console.log("Make sure Cursor is closed before importing!");

    const result = importHistory(folderPath, email, passphrase);

    if (!result.success) {
      console.error(`Import failed: ${result.error}`);
      process.exit(1);
    }

    console.log(`Successfully imported ${result.imported} conversations`);
    console.log("\nRestart Cursor to see the imported history");
  });

program
  .command("status")
  .description("Show sync status for current repo")
  .option("-p, --path <path>", "Project path (default: current directory)")
  .action(async (options) => {
    const folderPath = resolve(options.path || process.cwd());
    const repoRoot = getRepoRoot(folderPath);

    if (!repoRoot) {
      console.error("Not inside a git repository");
      process.exit(1);
    }

    const config = loadConfig(folderPath);
    if (config) {
      console.log(`Configured for: ${config.email}`);
      console.log(`Passphrase in keyring: ${config.passphraseInKeyring ? "yes" : "no"}`);
      console.log();
    }

    const syncDir = resolve(repoRoot, ".cursor-sync", "users");

    if (!existsSync(syncDir)) {
      console.log("No sync data found in this repo");
      console.log("Run 'cursor-sync push' to export your history");
      return;
    }

    const { readdirSync, readFileSync } = await import("fs");
    const users = readdirSync(syncDir);

    console.log(`Sync data found for ${users.length} user(s):\n`);

    for (const userHash of users) {
      const manifestPath = resolve(syncDir, userHash, "manifest.json");
      if (existsSync(manifestPath)) {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
        const date = new Date(manifest.exportedAt).toLocaleString();
        console.log(`  User: ${userHash}`);
        console.log(`  Last sync: ${date}`);
        console.log(`  Conversations: ${manifest.conversationCount}`);
        console.log();
      }
    }
  });

program
  .command("install-hook")
  .description("Install git hooks for auto-sync")
  .action(() => {
    const prePush = installHook();
    const postMerge = installPostMergeHook();

    if (prePush.success) {
      console.log("Pre-push hook installed (auto-sync on push)");
    } else {
      console.error(`Pre-push hook failed: ${prePush.error}`);
    }

    if (postMerge.success) {
      console.log("Post-merge hook installed (reminder after pull)");
    } else {
      console.error(`Post-merge hook failed: ${postMerge.error}`);
    }

    if (!prePush.success || !postMerge.success) {
      process.exit(1);
    }
  });

program
  .command("uninstall-hook")
  .description("Remove git hooks")
  .action(() => {
    const prePush = uninstallHook();
    const postMerge = uninstallPostMergeHook();

    if (prePush.success) {
      console.log("Pre-push hook removed");
    }
    if (postMerge.success) {
      console.log("Post-merge hook removed");
    }

    if (!prePush.success || !postMerge.success) {
      process.exit(1);
    }
  });

program.parse();
