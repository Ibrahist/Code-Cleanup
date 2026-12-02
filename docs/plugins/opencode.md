# OpenCode Plugin Format (`.opencode/`)

- **Status:** Verified
- **Sources:**
  - https://opencode.ai/docs/commands/
  - https://opencode.ai/docs/agents/
  - https://opencode.ai/docs/plugins/

## Verified Structure

```text
.opencode/
├── package.json              # Package metadata & version parity
├── README.md
├── commands/
│   ├── code-cleanup.md       # YAML frontmatter + prompt
│   └── code-cleanup-scan.md  # YAML frontmatter + dry-run prompt
├── agents/
│   └── code-cleanup.md       # Subagent definition (YAML frontmatter)
├── plugins/
│   └── code-cleanup.ts       # Plugin entry point
└── skills/
    └── code-cleanup/SKILL.md
```

## Installation

Place `.opencode/` at the repository root or copy its contents into `~/.config/opencode/`. Run `/code-cleanup` or `/code-cleanup-scan` in the OpenCode TUI.
