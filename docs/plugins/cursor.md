# Cursor Plugin Format (`.cursor-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://docs.cursor.com/context/plugins (cursor.com plugin docs)

## Verified Structure

```text
.cursor-plugin/
├── plugin.json               # Cursor plugin manifest
├── README.md
├── rules/
│   └── code-cleanup.mdc
├── skills/
│   └── code-cleanup/SKILL.md
└── commands/
    ├── code-cleanup.md
    └── code-cleanup-scan.md
```

## Manifest Fields

- `name` (required, lowercase kebab-case)
- `version`
- `description`
- `author` (`{ name, url }`)
- `rules`: `"./rules/"`
- `skills`: `"./skills/"`
- `commands`: `"./commands/"`

## Installation

Install `.cursor-plugin/` via Cursor Plugins settings or copy `commands/` and `skills/` into `.cursor/`.
