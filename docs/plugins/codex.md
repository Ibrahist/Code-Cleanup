# OpenAI Codex Plugin Format (`.codex-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://developers.openai.com/codex/plugins
  - https://developers.openai.com/codex/skills

## Verified Structure

```text
.codex-plugin/
├── plugin.json               # Compatibility manifest (or root plugin.json)
├── README.md
└── skills/
    ├── code-cleanup/SKILL.md
    └── code-cleanup-scan/SKILL.md
```

## Manifest Fields

- `name` (required)
- `version`
- `description`
- `author`
- `skills`: `"./skills/"`

## Installation

Load the plugin directory in Codex or copy `skills/code-cleanup` into `.agents/skills/` / `~/.codex/skills/`. Invoke via `$code-cleanup` or `$code-cleanup-scan`.
