# Kimi Code CLI Plugin Format (`.kimi-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://code.kimi.com/docs/plugins (MoonshotAI Kimi Code CLI plugin docs)

## Verified Structure

```text
.kimi-plugin/
├── plugin.json               # Manifest inside .kimi-plugin/ (or kimi.plugin.json at root)
├── README.md
├── skills/
│   └── code-cleanup/SKILL.md
└── commands/
    ├── code-cleanup.md
    └── code-cleanup-scan.md
```

## Manifest Fields

- `name`
- `version`
- `description`
- `skills`: `"./skills/"`
- `commands`: `"./commands/"`
- `interface`: `{ displayName, shortDescription, developerName }`

## Installation

Install via `/plugins` inside Kimi Code CLI or `kimi plugin install ./.kimi-plugin`.
