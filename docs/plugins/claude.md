# Claude Code Plugin Format (`.claude-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://code.claude.com/docs/en/plugins
  - https://code.claude.com/docs/en/plugin-marketplaces

## Verified Structure

```text
.claude-plugin/
├── plugin.json               # Plugin manifest
├── marketplace.json          # Marketplace catalog entry
├── README.md
├── skills/
│   └── code-cleanup/SKILL.md
└── commands/
    ├── code-cleanup.md
    └── code-cleanup-scan.md
```

## Manifest Fields

- `plugin.json`: `name` (required), `version`, `description`, `author` (`{ name, url }`), `license`, `repository`, `keywords`.
- `marketplace.json`: `name`, `owner`, `plugins[]` with `name`, `source`, `version`, `description`, `keywords`.

## Installation

- Local test: `claude --plugin-dir ./.claude-plugin`
- Marketplace: `/plugin marketplace add <repo-url>` then `/plugin install code-cleanup@code-cleanup`
