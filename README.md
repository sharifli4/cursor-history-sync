# cursor-history-sync

Sync Cursor AI agent history across machines. Your conversations travel with your code.

## The Problem

Cursor stores agent/composer history locally. When you work on the same project from multiple machines (work + home), your conversation history doesn't follow you.

## The Solution

This CLI tool:
- Exports your agent history, encrypts it with your passphrase
- Stores it in `.cursor-sync/` inside your repo
- Imports and remaps workspace IDs on another machine
- Threads appear in Cursor's native UI

Each user's data is isolated — teammates can't read your history (encrypted with your passphrase).

## Installation

```bash
npm install -g cursor-history-sync
```

Or clone and link:

```bash
git clone https://github.com/yusefnapora/cursor-history-sync.git
cd cursor-history-sync
npm install
npm run build
npm link
```

## Quick Start

### First-time setup (run once per repo, per machine)

```bash
cd /path/to/your/project
cursor-sync configure
```

This will:
1. Ask for your email (used as identifier, stored as hash)
2. Ask for a passphrase (stored in system keyring)
3. Install git hooks for automatic sync

### Daily workflow

**On machine A (e.g., work):**

```bash
# Work normally, then push
git add . && git commit -m "my changes"
git push  # ← history syncs automatically via pre-push hook
```

**On machine B (e.g., home):**

```bash
git pull
# You'll see: "[cursor-sync] Sync data found. Run 'cursor-sync pull'..."

# Close Cursor first, then:
cursor-sync pull

# Reopen Cursor — your threads are there
```

## Commands

| Command | Description |
|---------|-------------|
| `cursor-sync configure` | Set up sync for this repo (email, passphrase, hooks) |
| `cursor-sync push` | Export history to `.cursor-sync/` |
| `cursor-sync pull` | Import history from `.cursor-sync/` |
| `cursor-sync status` | Show sync status and users |
| `cursor-sync install-hook` | Install git hooks manually |
| `cursor-sync uninstall-hook` | Remove git hooks |

### Options

```bash
cursor-sync push --help
cursor-sync pull --help
```

Common options:
- `-e, --email <email>` — your email
- `-p, --path <path>` — project path (default: current directory)
- `--passphrase <pass>` — encryption passphrase (or set `CURSOR_SYNC_PASSPHRASE` env var)

## How It Works

### Storage

History is stored in your repo:

```
.cursor-sync/
├── config.json           # your email (for hooks)
└── users/
    └── <sha256-hash>/    # each user's data (isolated)
        ├── manifest.json # metadata (unencrypted)
        └── history.enc   # conversations (AES-256-GCM encrypted)
```

### What gets synced

- Agent thread metadata (names, timestamps)
- Conversation transcripts (messages, tool calls)
- Workspace ID mappings (remapped on import)

### Security

- Email is hashed (SHA-256, truncated) — others see `973dfe46...`, not your email
- History is encrypted with AES-256-GCM using your passphrase
- Passphrase stored in system keyring (Linux: `secret-tool`, macOS: Keychain)
- Each user's data is completely isolated

### Path Independence

The tool handles different project paths on different machines:
- Work: `/home/user/work/myproject`
- Home: `/Users/user/projects/myproject`

Workspace IDs are remapped during import to match your local Cursor installation.

## Requirements

- Node.js 20+
- Git
- Cursor IDE
- Linux: `libsecret` for keyring (`sudo apt install libsecret-tools`)
- macOS: Keychain (built-in)

## Limitations

- **Close Cursor before `pull`** — the tool writes to Cursor's SQLite databases
- **Undocumented storage** — Cursor's internal format may change between versions
- **Same Cursor version recommended** — major version differences might cause issues

## Troubleshooting

### "No agent history found"

Open the project in Cursor and have at least one agent conversation first.

### "No Cursor workspace found"

Open the folder in Cursor at least once to create the workspace.

### Import doesn't show threads

1. Make sure Cursor is fully closed
2. Run `cursor-sync pull` again
3. Restart Cursor

### Passphrase not found

Set the environment variable:

```bash
export CURSOR_SYNC_PASSPHRASE="your-passphrase"
```

Or reconfigure:

```bash
cursor-sync configure
```

## License

MIT
