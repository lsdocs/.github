# img-gen Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** img-gen on lsdocs' CI, Renovate and release-plz, with its Python binding in its own, separately versioned crate (closes img-gen #9).

**Architecture:** `bindings/python` (`img-gen-python`, unpublished `cdylib`) holds the `#[pymodule]` moved from `crates/img-gen/src/python_binding.rs`. `img-gen` becomes a plain library. The root `pyproject.toml` becomes a uv workspace. Releases follow the lsdocs flow.

**Tech Stack:** Rust, pyo3/maturin, uv, nur, release-plz, Sphinx, GitHub Actions, Renovate.

**Spec:** `lsdocs/.github` `docs/superpowers/specs/2026-12-10-migrate-repos-into-lsdocs-design.md` (part B).

## Global Constraints

- Work in `2bndy5/img-gen` on branch `claude/keen-gauss-srtj3r`. Merge after the transfer to `lsdocs`. Do this after the redist-icons and fontsource-downloader migrations.
- `img-gen-python` starts at `0.2.5` (current PyPI). PyPI name `img-gen`, import name `img_gen`. No `version_group`.
- `requires-python = ">=3.11"`. Drop `; python_version >= '3.11'` from `pre-commit==4.6.2`. Regenerate `uv.lock`.
- Existing `crates/*/CHANGELOG.md` entries keep their format.
- `repository = "https://github.com/lsdocs/img-gen"`, `homepage = "https://lsdocs.github.io/img-gen"`.
- Reusable workflows at `@main`. Actions SHA-pinned as in lsdocs-rst. `permissions: {}` at the top level.
- Node.js binding (#6): out of scope.

## Review Focus

- The Python tests share asset files (`layouts/`, images, the `.ttf`) with the Rust tests in `crates/img-gen/tests/`. They stay there, and `pytest` is pointed at that directory (plan's call), so both suites keep finding their assets (Task 1).
- `img-gen` without features must no longer pull `pyo3`, `reqwest` or `tokio` (`cargo tree -p img-gen` shows none) (Task 1).
- release-plz must not re-propose `img-gen-python` 0.2.5. The seed tag prevents that (Task 3).
- `img-gen-spec` bumped alone: `img-gen` and `img-gen-python` both get bumped (Task 3 verification).
- `.gitlab-ci.yml`: leave it unchanged (not part of the GitHub migration). Mention it to the maintainer.

---

### Task 1: Split out the binding crate

**Files:**
- Create: `bindings/python/Cargo.toml`, `bindings/python/src/lib.rs` (moved from `crates/img-gen/src/python_binding.rs`), `bindings/python/pyproject.toml`, `bindings/python/README.md`, `bindings/python/CHANGELOG.md`
- Move: `img_gen.pyi` → `bindings/python/`
- Modify: `Cargo.toml` (members add `"bindings/*"`; `repository`/`homepage`), `crates/img-gen/Cargo.toml` (drop `[lib] crate-type`, `pyo3` feature, optional `pyo3`/`reqwest`/`tokio`), `crates/img-gen/src/lib.rs` (drop `mod python_binding`), root `pyproject.toml` (uv workspace `img-gen-workspace`, `package = false`, members `["bindings/python"]`, `dependencies = ["img-gen"]`, source workspace; keep the dev/docs/test groups, `[tool.mypy] files = ["bindings/python/img_gen.pyi", "crates/img-gen/tests/*.py"]`, `[tool.pytest.ini_options] testpaths = ["crates/img-gen/tests"]`), `nurfile` (`nur install` reinstall package name unchanged: `img-gen`), `uv.lock`

**Interfaces:**
- Produces: crate `img-gen-python` 0.2.5, `publish = false`, `[lib] name = "img_gen", crate-type = ["cdylib"], test = false, doctest = false`. It depends on `img-gen` (path), `img-gen-spec` and `img-gen-renderer` with `features = ["pyo3"]`, and `pyo3` (workspace). `src/lib.rs` imports the types from `img_gen::` instead of `crate::`.

- [ ] **Step 1:** Run `uv run pytest` on the current tree and record the pass count (the baseline).
- [ ] **Step 2:** Make the split. `bindings/python/pyproject.toml` takes the old root's `[project]` metadata (`name = "img-gen"`, `requires-python = ">=3.11"`, classifiers, `dynamic = ["version"]`) and `[tool.maturin] features = []` (the dependency features are set in `Cargo.toml`). It has no `manifest-path`.
- [ ] **Step 3:** Verify:
  - `uv sync --all-groups --reinstall-package img-gen && uv run pytest` gives the baseline pass count.
  - `cargo test --workspace` passes.
  - `cargo tree -p img-gen -e normal | grep -E 'pyo3|reqwest|tokio'` prints nothing.
  - `uv run mypy` passes.
- [ ] **Step 4:** Commit `refactor: move the Python module into bindings/python`.

### Task 2: Tooling, nurfile, CI, Pages

**Files:**
- Create: `.config/mise.toml`, `.config/mise.deny.toml`, `.config/deny.toml`, `rust-toolchain.toml`, `.python-version` (`3.15`), `.github/workflows/{ci,deny,pages}.yml`
- Modify: `nurfile` (add `nur ci`, `nur deny`; move `run-cmd` from `.github/common.nu` to `scripts/run.nu`)
- Delete: `.github/workflows/{rust,python}.yml`, `.github/common.nu`

- [ ] **Step 1:** mise/deny/toolchain files from lsdocs-rst (`cargo:nur`, `uv`). `deny.toml`'s license list must pass for the current dependency tree.
- [ ] **Step 2:** `nur ci`: `nur lint --check`, `nur test`, `nur test py`, `uv run mypy`, `uv run pre-commit run --all-files`. `nur test` uses `cargo llvm-cov nextest`. Either add `cargo:cargo-llvm-cov` and `cargo:cargo-nextest` to a `.config/mise.ci.toml` that `nur ci` sets with `MISE_ENV=ci`, or have `nur ci` run plain `cargo nextest run`. Pick whichever keeps `mise install` minimal (the org's rule).
- [ ] **Step 3:** `ci.yml`/`deny.yml` as lsdocs-rst's (Linux only). `pages.yml`: the docs build and deploy jobs from the old `python.yml`, on push to `main`, using `nur docs`.
- [ ] **Step 4:** Verify: `nur ci` passes. actionlint and zizmor clean.
- [ ] **Step 5:** Commit `ci: lsdocs tooling and reusable workflows; require Python 3.11`.

### Task 3: release-plz, tag workflow, Renovate

**Files:**
- Create: `.config/release-plz.toml`, `.github/workflows/{release,release-check,tag}.yml`, `renovate.json`
- Modify or delete: `.config/cliff.toml` (as in the fontsource-downloader plan, Task 3)
- Delete: `.github/workflows/bump-n-release.{yml,nu}`, `.github/dependabot.yml`

- [ ] **Step 1:** `release-plz.toml`: lsdocs-rst's `[workspace]`, plus `[[package]] name = "img-gen-python"`, `publish = false`, `git_only = true`.
- [ ] **Step 2:** `release.yml`, `release-check.yml` (`crates` plus `wheels` with `working-directory: bindings/python`), and `tag.yml` (`release`, plus `wheels` and `publish-pypi` for `img-gen-python/v*`). Copy them from lsdocs-rst without the node and lua jobs.
- [ ] **Step 3:** Seed tag `img-gen-python/v0.2.5` at the commit that splits the binding into its own crate (not the one tagged `img-gen/v0.2.5`: `git_only` looks for the package in the tagged commit). Check that this commit has no workflow triggered by `*/v*` tags. Merge the PR with a merge commit, so that commit stays on `main`. Push the tag after the transfer. Drop `changelog_config` as fontsource-downloader did: release-plz's template context has no `remote.github`.
- [ ] **Step 4:** Verify:
  - On a scratch branch with a `fix:` commit in `crates/img-gen-spec/src`, `release-plz update --config .config/release-plz.toml` bumps `img-gen-spec`, `img-gen-renderer`, `img-gen` and `img-gen-python`. Configure it as in the fontsource-downloader plan if it doesn't.
  - `renovate-config-validator renovate.json` passes.
- [ ] **Step 5:** Commit `ci: release with release-plz; Renovate`. Push.
- [ ] **Step 6 (maintainer):**
  1. Transfer.
  2. Install the Apps and secrets.
  3. Create the `release` environment.
  4. Add crates.io trusted publishers for `img-gen-spec`, `img-gen-renderer` and `img-gen` (`release.yml`), and the PyPI one for `img-gen` (`tag.yml`).
  5. Switch Pages to GitHub Actions in the new repository.
  6. Push the seed tag `img-gen-python/v0.2.5` (at the binding split commit).
  7. Merge with a merge commit (not squash), so the seed tag's commit stays on `main`.
  8. Delete the `BUMP_N_RELEASE` secret and the `staging-deployment` environment.
  9. Make release-check's `pypi-version` a required status check.
