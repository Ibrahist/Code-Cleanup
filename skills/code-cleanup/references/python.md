# Python Cleanup Reference

## Tools Used (Only When Detected AND Installed)

- **Ruff** (`ruff check --output-format json .`):
  - Fixes marked `fix.applicability === "safe"` (such as `F401` unused imports) map to `SAFE` when not in protected paths.
  - Other lint rules map to `REVIEW` or `REPORT_ONLY`.
- **Ruff format** (`ruff format --check`): Formatting checks (`SAFE`).

## Protected Paths

Never edit `.venv`, `venv`, `__pycache__`, `migrations`, `dist`, `build`, `poetry.lock`, `uv.lock`, or generated protobuf/ORM artifacts.

## Dynamic Usage Pitfalls in Python

Watch for `importlib.import_module()`, Django `INSTALLED_APPS` / `urls.py`, FastAPI/Flask route decorators, Celery task discovery, and `pytest` conftest fixtures before flagging modules or functions as unused.
