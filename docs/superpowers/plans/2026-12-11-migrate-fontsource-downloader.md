# fontsource-downloader Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** fontsource-downloader on lsdocs' CI, Renovate and release-plz, with its Python binding in its own, separately versioned crate.

**Architecture:** The root becomes a Cargo workspace whose root package stays `fontsource_downloader` (lib only). The library keeps its `pyo3` feature for its `#[pyclass]` types. `bindings/python` (`fontsource-downloader-python`, unpublished `cdylib`) holds the `#[pymodule]`. The root `pyproject.toml` becomes a uv workspace, as in lsdocs-rst. Releases follow the lsdocs flow: release PR, merge, tags, `tag.yml`.

**Tech Stack:** Rust, pyo3/maturin, uv, nur, release-plz, GitHub Actions, Renovate.

**Spec:** `lsdocs/.github` `docs/superpowers/specs/2026-12-10-migrate-repos-into-lsdocs-design.md` (part D, with B's release setup).

## Global Constraints

- Work in `2bndy5/fontsource-downloader` on branch `claude/keen-gauss-srtj3r` (attach it with push access first). Merge after the transfer to `lsdocs`.
- Crate name stays `fontsource_downloader`. The PyPI name stays `fontsource-downloader`. The import name stays `fontsource_downloader`.
- `fontsource-downloader-python` starts at version `0.4.0` (current PyPI). No `version_group`.
- `requires-python = ">=3.11"`. Drop the marker `; python_version >='3.11'` from `pre-commit`. Regenerate `uv.lock`.
- Reusable workflows at `lsdocs/.github/...@main`. Third-party actions SHA-pinned as in lsdocs-rst. `permissions: {}` at the top level.
- `repository = "https://github.com/lsdocs/fontsource-downloader"`.

## Review Focus

- Consumers of the crate without `pyo3` must still get no TLS backend (`cargo tree -e features -p fontsource_downloader` shows no `default-tls` without the feature) (Task 1).
- `import fontsource_downloader` from the built wheel exposes the same ten classes as before (Task 1 test).
- release-plz must not propose re-releasing the binding at 0.4.0. The seed tag prevents that (Task 3).
- The library bumped alone: the binding gets at least a patch bump in the same release PR (Task 3 verification).
- The `.pyi` stubs still match the module: `mypy` and `stubtest` (if used today) pass (Task 1).

---

### Task 1: Split out the binding crate

**Files:**
- Modify: `Cargo.toml` (add `[workspace] members = ["bindings/python"]`, `[workspace.package]` for edition/license/repository, drop `cdylib` and `exclude` Python entries), `src/lib.rs` (remove the `#[pymodule]` fn)
- Create: `bindings/python/Cargo.toml`, `bindings/python/src/lib.rs`, `bindings/python/pyproject.toml`, `bindings/python/README.md`, `bindings/python/CHANGELOG.md` (empty, release-plz header)
- Move: `fontsource_downloader.pyi` → `bindings/python/`, `tests/test_binding.py` → `bindings/python/tests/`
- Modify: root `pyproject.toml` → uv workspace (`name = "fontsource-downloader-workspace"`, `package = false`, members `["bindings/python"]`, `dependencies = ["fontsource-downloader"]`, source `workspace = true`, the dev/docs/test groups stay here), `uv.lock`

**Interfaces:**
- Produces: crate `fontsource-downloader-python` 0.4.0, `publish = false`, `[lib] name = "fontsource_downloader", crate-type = ["cdylib"], test = false, doctest = false`. It depends on `fontsource_downloader = { path = "../..", version = "0.4.0", features = ["pyo3"] }`, `pyo3`, and `pyo3-log`.

- [ ] **Step 1: Write the failing test:** add to `bindings/python/tests/test_binding.py`:
  ```python
  def test_module_exports():
      import fontsource_downloader as m
      for name in ["FontFileType", "FontQuery", "Weight", "FontSourceClient",
                   "FontListCacheInfo", "FamilyCacheInfo", "FontSourceFamily",
                   "VariableAxis", "FontSourceVariable", "VariableCacheInfo"]:
          assert hasattr(m, name)
  ```
- [ ] **Step 2:** Do the moves and the crate split. `bindings/python/src/lib.rs` holds `#[pymodule] fn fontsource_downloader` with `pyo3_log::init()` and the ten `add_class` calls, all using the library's types. The `pyproject.toml` takes the old one's metadata, `requires-python = ">=3.11"`, `dynamic = ["version"]`, and `[tool.maturin] features = ["fontsource_downloader/pyo3"]` (or the dependency's features as set above).
- [ ] **Step 3:** Verify:
  - `uv sync --all-groups --reinstall-package fontsource-downloader && uv run pytest bindings/python/tests -v` passes, including `test_module_exports`.
  - `cargo test --workspace` passes.
  - `cargo tree -e features -p fontsource_downloader | grep default-tls` prints nothing.
  - `uv run mypy` passes.
- [ ] **Step 4:** Commit `refactor: move the Python module into bindings/python`.

### Task 2: Tooling, nurfile, CI

**Files:**
- Create: `.config/mise.toml`, `.config/mise.deny.toml`, `.config/deny.toml`, `rust-toolchain.toml`, `.python-version` (`3.15`), `.github/workflows/ci.yml`, `.github/workflows/deny.yml`, `.github/workflows/pages.yml`
- Modify: `nurfile` (add `nur ci`, `nur deny`; `nur test py` and `nur install` use the new package path)
- Delete: `.github/workflows/{rust,python,pre-commit}.yml`, `.github/requirements.txt`

- [ ] **Step 1:** Copy the mise, deny and toolchain files from lsdocs-rst, trimming the tools to `cargo:nur` and `uv`.
- [ ] **Step 2:** `nur ci`: `cargo fmt --check`, `cargo clippy --workspace --all-targets --all-features -- -D warnings`, `cargo test --workspace`, `nur test py`, `uv run mypy`, `uv run pre-commit run --all-files`.
- [ ] **Step 3:** `ci.yml`, `deny.yml`: as lsdocs-rst's, Linux only. Keep the PR-title `committed` job from the old `pre-commit.yml`, with the title passed through `env`. `pages.yml`: the Sphinx build and Pages deploy from the old `python.yml`, on push to `main`.
- [ ] **Step 4:** Verify: `nur ci` passes. actionlint and zizmor clean.
- [ ] **Step 5:** Commit `ci: lsdocs tooling and reusable workflows; require Python 3.11`.

### Task 3: release-plz and tag workflow

**Files:**
- Create: `.config/release-plz.toml`, `.github/workflows/release.yml`, `.github/workflows/release-check.yml`, `.github/workflows/tag.yml`
- Modify: `.config/cliff.toml` (delete if release-plz's default changelog format matches `CHANGELOG.md`'s existing entries; otherwise point `changelog_config` at it)
- Delete: `.github/workflows/bump-n-release.{yml,nu}`

- [ ] **Step 1:** `release-plz.toml`: lsdocs-rst's `[workspace]` section. Then `[[package]] name = "fontsource-downloader-python"`, `publish = false`, `git_only = true`, with no `version_group`.
- [ ] **Step 2:** `release.yml`, `release-check.yml` (`crates` and `wheels` jobs, `working-directory: bindings/python`) and `tag.yml` (`release`, `wheels` and `publish-pypi` for `fontsource-downloader-python/v*`): copy lsdocs-rst's and drop the node and lua jobs.
- [ ] **Step 3: Seed tag:** create `fontsource-downloader-python/v0.4.0` locally at the Task 1 commit (the binding split). The commit tagged `v0.4.0` doesn't work: `git_only` checks out the tagged commit and looks for the package there, and it doesn't exist yet. The split commit has no `tag.yml`, and its old workflows only match `v*` tags, so nothing runs. It must stay on `main`, so the PR is merged with a merge commit, not squashed. Push the tag only after the transfer (Step 6). The published crate needs no seed: release-plz compares it with crates.io.
- [ ] **Step 4:** Verify:
  - `release-plz update --config .config/release-plz.toml` on a scratch branch with a `fix:` commit touching `src/` bumps `fontsource_downloader` to 0.4.1 **and** `fontsource-downloader-python`.
  - If it doesn't bump the binding, add the bump rule release-plz offers (`dependencies_update`, or a `release_commits`/changelog setting). Record which one in `release-plz.toml` with a comment.
  - Discard the scratch branch.
- [ ] **Step 5:** `renovate.json` extending the preset. Delete `dependabot.yml`. Commit `ci: release with release-plz; Renovate`. Push.
- [ ] **Step 6 (maintainer):**
  1. Transfer the repository.
  2. Install the Apps and secrets.
  3. Create the `release` environment.
  4. Add the crates.io trusted publisher for `fontsource_downloader` (`release.yml`) and the PyPI one for `fontsource-downloader` (`tag.yml`).
  5. Push the seed tag.
  6. Merge the PR with a merge commit (not squash), so the seed tag's commit stays on `main`.
  7. Delete the `deployment-staging` environment and its secrets.
  8. Make release-check's `pypi-version` a required status check, so a release PR can't tag a binding version PyPI already has.
