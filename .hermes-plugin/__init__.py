# generated, do not edit
from pathlib import Path

SKILLS_DIR = Path(__file__).parent / "skills"


def register(ctx) -> None:
    """Register Code Cleanup skills with Hermes Agent."""
    ctx.register_skill(
        name="code-cleanup",
        path=SKILLS_DIR / "code-cleanup" / "SKILL.md",
        description="Run the full Code Cleanup workflow (detect, branch, baseline, scan, triage, safe fixes, verify, report).",
    )
    ctx.register_skill(
        name="code-cleanup-scan",
        path=SKILLS_DIR / "code-cleanup-scan" / "SKILL.md",
        description="Read-only Code Cleanup scan (--dry-run): detect stack, run tools, triage findings, and generate report without editing files.",
    )
