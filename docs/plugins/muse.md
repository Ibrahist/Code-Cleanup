# Muse Code Plugin Format (`.muse-plugin/`)

- **Status:** Partially Verified / Experimental (**Needs human review**)
- **Sources:**
  - https://github.com/meta-models/muse-code-sdk
  - https://meta-models.github.io/muse-code-sdk/

## Notes on Verification

Muse Code uses `.muse-plugin/plugin.json` gated behind `MUSE_EXPERIMENTAL_PLUGINS=1`, and supports portable `SKILL.md` files and select Claude-compatible fields. Because the plugin subsystem is experimental and full optional field schemas may evolve, `.muse-plugin/plugin.json` is kept minimal (`name`, `version`, `description`, `author`, `license`, `repository`, `keywords`) alongside portable `skills/` (`SKILL.md`).

## Structure

```text
.muse-plugin/
├── plugin.json               # Minimal manifest
├── README.md                 # Notes experimental status
└── skills/
    ├── code-cleanup/SKILL.md
    └── code-cleanup-scan/SKILL.md
```

## Installation

```bash
MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user
MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins approve code-cleanup
```
