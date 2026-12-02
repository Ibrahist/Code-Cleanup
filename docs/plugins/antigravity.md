# Google Antigravity Plugin Format (`.antigravity-plugin/`)

- **Status:** Verified
- **Sources:**
  - Antigravity builtin `plugin` skill (`C:\Users\ibrahxbt\.gemini\antigravity\builtin\skills\plugin\SKILL.md`)
  - Antigravity builtin `agy-customizations` skill (`C:\Users\ibrahxbt\.gemini\antigravity\builtin\skills\agy-customizations\SKILL.md`)

## Verified Structure

```text
.antigravity-plugin/
├── plugin.json               # JSONC/JSON manifest (strict top-level keys)
├── README.md                 # User-facing documentation
├── skills/
│   ├── code-cleanup/SKILL.md
│   └── code-cleanup-scan/SKILL.md
├── agents/
│   ├── code-cleanup.md
│   └── code-cleanup-scan.md
└── rules/
    └── AGENTS.md             # Plain markdown, always active when plugin enabled
```

## Manifest (`plugin.json`) Rules

Antigravity silently ignores unknown top-level keys. Supported fields used:

- `name` (kebab-case string)
- `displayName` (string)
- `version` (string)
- `description` (string)
- `author` (`{ name, url }`)
- `repository` (string)
- `suggestedPrompts` (up to 3 strings)

## Installation

Copy or symlink `.antigravity-plugin/` into `~/.gemini/config/plugins/code-cleanup/` (or open via Customizations UI).
