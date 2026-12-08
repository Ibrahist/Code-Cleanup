# Claude Code Plugin Format (`.claude-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://code.claude.com/docs/en/plugins
  - https://code.claude.com/docs/en/plugin-marketplaces

## Verified Structure

Only manifests live inside `.claude-plugin/`; `skills/` and `commands/` live at the plugin root (repository root for `"source": "./"`):

```text
.
├── .claude-plugin/
│   ├── plugin.json               # Plugin manifest
│   └── marketplace.json          # Marketplace catalog entry (source: "./")
├── skills/
│   ├── code-cleanup/
│   │   ├── SKILL.md
│   │   ├── references/
│   │   └── scripts/              # Bundled scanner + CLI scripts
│   └── code-cleanup-scan/
│       └── SKILL.md
└── commands/
    ├── code-cleanup.md
    └── code-cleanup-scan.md
```

## Manifest Fields

- `plugin.json`: `name` (required), `version`, `description`, `author` (`{ name, url }`), `license`, `repository`, `keywords`, `skills` (`"./skills/"`), `commands` (`"./commands/"`).
- `marketplace.json`: `name`, `owner`, `plugins[]` with `name`, `source` (`"./"`), `version`, `description`, `keywords`.

## Installation

- Local test: `claude --plugin-dir .`
- Validate: `claude plugin validate .`
- Marketplace: `/plugin marketplace add <repo-url>` then `/plugin install code-cleanup@code-cleanup`
