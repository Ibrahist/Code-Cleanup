# Devin Plugin Format (`.devin-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://docs.devin.ai/work-with-devin/plugins
  - https://docs.devin.ai/work-with-devin/skills

## Verified Structure

```text
.devin-plugin/
├── plugin.json               # Devin plugin manifest
├── AGENTS.md                 # Always-on rules
├── README.md
└── skills/
    ├── code-cleanup/SKILL.md
    └── code-cleanup-scan/SKILL.md
```

## Manifest Fields

- `name`
- `version`
- `description`
- `author`
- `repository`
- `license`

## Installation

Add the repository or `.devin-plugin/` bundle in Devin Plugins (Personal, Organization, or Enterprise scope). Invoke via `/code-cleanup:code-cleanup` or `/code-cleanup:code-cleanup-scan`.
