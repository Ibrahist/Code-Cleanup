# Hermes Agent Plugin Format (`.hermes-plugin/`)

- **Status:** Verified
- **Sources:**
  - https://github.com/NousResearch/hermes-agent (Hermes plugins & `ctx.register_skill` documentation)

## Verified Structure

```text
.hermes-plugin/
├── plugin.yaml               # Primary Hermes plugin manifest
├── plugin.json               # JSON mirror for cross-tool validation
├── __init__.py               # Calls register(ctx) -> ctx.register_skill(...)
├── README.md
└── skills/
    ├── code-cleanup/SKILL.md
    └── code-cleanup-scan/SKILL.md
```

## Manifest & Entry Point

- `plugin.yaml`: `name`, `version`, `description`, `author`.
- `__init__.py`: defines `register(ctx)` which registers `code-cleanup` and `code-cleanup-scan` skills from `./skills/`.

## Installation

Copy `.hermes-plugin/` to `~/.hermes/plugins/code-cleanup/` and run:

```bash
hermes plugins enable code-cleanup
hermes plugins doctor code-cleanup --ci
```
