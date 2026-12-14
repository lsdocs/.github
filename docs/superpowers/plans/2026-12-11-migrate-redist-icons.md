# redist-icons Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** redist-icons runs on lsdocs' CI, Renovate, release App and trusted publishing, and releases a pack automatically when a merged PR changes its version.

**Architecture:** A root `nurfile` replaces the nu scripts. CI calls `lsdocs/.github`'s `ci.yml`/`deny.yml`. `regen.yml` regenerates sources on same-repo PRs and pushes with the release App's token. `release.yml` tags each pack whose version is neither on crates.io nor tagged. `tag.yml` publishes the tagged pack to crates.io and PyPI and creates its GitHub release.

**Tech Stack:** nushell (nur), bun, uv/maturin, GitHub Actions, Renovate.

**Spec:** `lsdocs/.github` `docs/superpowers/specs/2026-12-10-migrate-repos-into-lsdocs-design.md` (part A).

## Global Constraints

- Work in `2bndy5/redist-icons` on branch `claude/keen-gauss-srtj3r`. Merge only after the repository is transferred to `lsdocs` (Task 7): the workflows need the org secrets `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY`.
- Reusable workflows and actions from `lsdocs/.github` are used at `@main`. Every third-party action is pinned to a commit SHA with a `# vX.Y.Z` comment (copy the pins `lsdocs/lsdocs-rst` uses).
- Every workflow has a top-level `permissions: {}` and per-job permissions.
- Tags are `<crate>/v<version>` with the crate name (`octicons-pack/v19.43.0`).
- `requires-python = ">=3.11"` in every pack's `pyproject.toml`. Regenerate `uv.lock` with `uv lock`. Remove dependency markers that the range makes always true.
- `repository` is `https://github.com/lsdocs/redist-icons` everywhere it appears.
- Packs: `fontawesome` → `fontawesome-free-pack` (`@fortawesome/fontawesome-free`, gen task `fa`); `mdi` → `material-design-icons-pack` (`@mdi/svg`, `mdi`); `octicons` → `octicons-pack` (`@primer/octicons`, `oct`); `simple-icons` → `simple-icons-pack` (`simple-icons`, `si`).
- A pack is never published with sources not regenerated from its `package.json` version.

## Review Focus

- A PR changes two packs' `package.json` at once: `nur gen --changed` regenerates both (Task 2 test).
- A PR from a fork: `regen.yml` must skip, not fail for lack of secrets (Task 4 `if:`).
- The first push to `main` after migration: the current versions are on crates.io but have no new-style tag, so nothing may be tagged (Task 5 test).
- A tag pushed but its publish failed: re-running `tag.yml` must succeed (crates.io: skip if the version exists; PyPI: `skip-existing`) (Task 6).
- Regeneration that changes nothing must push nothing (no CI loop) (Task 4).

---

### Task 1: Tooling (mise, toolchain, Python range)

**Files:**
- Create: `.config/mise.toml`, `.config/mise.deny.toml`, `.config/deny.toml`, `rust-toolchain.toml`, `.python-version`
- Modify: `crates/*/pyproject.toml`, `Cargo.toml`, `uv.lock`, `crates/*/README.md` (repository links only)

- [ ] **Step 1:** `.config/mise.toml` `[tools]`: `"cargo:nur" = "0.32.0"`, `uv` (lsdocs-rst's version), `bun` (the version `bun.lock` was made with). `[settings] idiomatic_version_file_enable_tools = ["python"]`. Copy `mise.deny.toml` and `deny.toml` from lsdocs-rst. Adjust `deny.toml`'s license list so the packs' own licenses (MIT, CC-BY-4.0, CC0-1.0, OFL-1.1, Apache-2.0: check each pack's `LICENSE`) pass.
- [ ] **Step 2:** `rust-toolchain.toml` as in lsdocs-rst. `.python-version`: `3.15`.
- [ ] **Step 3:** In each `crates/*/pyproject.toml`, set `requires-python = ">=3.11"`. Add `[project.urls] source = "https://github.com/lsdocs/redist-icons"`. Set the workspace `repository`. Run `uv lock`.
- [ ] **Step 4:** Verify: `mise install && uv sync --all-groups && cargo build --workspace` succeeds. `git diff uv.lock` shows no `python_full_version < '3.11'` entries.
- [ ] **Step 5:** Commit `build: lsdocs tooling (mise, rust-toolchain); require Python 3.11`.

### Task 2: nurfile (`gen`, `ci`, `deny`)

**Files:**
- Create: `nurfile`, `scripts/packs.nu`, `scripts/packs.test.nu`

**Interfaces:**
- Produces: `scripts/packs.nu` exports
  - `packs []: nothing -> table<dir: string, crate: string, npm: string, task: string>`, the table in Global Constraints, read from `crates/*/Cargo.toml` and `package.json`.
  - `changed-packs [base: string]: nothing -> list<string>`, the `dir`s whose `crates/<dir>/package.json` differs between `base` and `HEAD`.
  - `unreleased-packs []: nothing -> list<record<crate: string, version: string>>`, used by Task 5.
- Produces: nur tasks `nur gen [...dirs] [--changed <base>]`, `nur ci`, `nur deny`, `nur fmt [--check]`.

- [ ] **Step 1: Write the failing tests** in `scripts/packs.test.nu`, run with `nu scripts/packs.test.nu`, using `std assert`:
  - `packs | length` is 4, and the `octicons` row is `{dir: octicons, crate: octicons-pack, npm: "@primer/octicons", task: oct}`.
  - In a temp git repo (`mktemp -d`, `git init`, two commits changing `crates/mdi/package.json` and `crates/octicons/package.json` in the second), `changed-packs HEAD~1` equals `[mdi octicons]` (sorted).
  - `changed-packs HEAD` is empty.
- [ ] **Step 2:** Run it. Expected: it FAILS (`scripts/packs.nu` missing).
- [ ] **Step 3:** Implement `packs` and `changed-packs` (`git diff --name-only <base> HEAD -- crates/*/package.json`). `changed-packs` takes the repo path from the current directory.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** `nurfile` tasks:
  - `nur gen`: `bun run gen:<task>` for each given or changed pack. Then `uv run pre-commit run --all-files`, ignoring its exit code, because pre-commit exits non-zero when it fixes files.
  - `nur fmt [--check]`: `cargo fmt`, `bun run format[:check]`, `uv run ruff format [--check]`.
  - `nur ci`: `nur fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `uv sync --all-groups`, `uv run pytest crates`, `uv run mypy`, `uv run pre-commit run --all-files`, `nu scripts/packs.test.nu`.
  - `nur deny`: as lsdocs-rst's, without `org-env`.
  - Move `run-cmd` from `.github/workflows/common.nu` into `scripts/run.nu`.
- [ ] **Step 6:** Verify: `nur ci` passes locally. `nur gen octicons` leaves `git status` clean on an up-to-date tree.
- [ ] **Step 7:** Commit `build: nurfile for gen, ci and deny`.

### Task 3: CI workflows

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/deny.yml`
- Delete: `.github/workflows/{rust,python,pre-commit}.yml`, `.github/dyn-ci-matrix/`

- [ ] **Step 1:** `ci.yml`: as lsdocs-rst's, Linux only (no `os` input), no `msrv` job. Keep the `conventional-commit` PR-title job from the old `pre-commit.yml` as a job of this workflow (`.config/committed.toml` stays). The PR title goes through `env`, never inline `${{ }}` in `run:`.
- [ ] **Step 2:** `deny.yml`: copy lsdocs-rst's.
- [ ] **Step 3:** Verify: `mise x actionlint -- actionlint` and `mise x zizmor -- zizmor .github` report nothing.
- [ ] **Step 4:** Commit `ci: use lsdocs reusable workflows`.

### Task 4: Regeneration on PRs (`regen.yml`)

**Files:**
- Create: `.github/workflows/regen.yml`
- Delete: `.github/workflows/check-updates.{yml,nu}`

**Interfaces:**
- Consumes: `nur gen --changed <base>` (Task 2).

- [ ] **Step 1:** `regen.yml`:
  - On `pull_request` to `main` (`opened`, `synchronize`, `reopened`), paths `crates/*/package.json`, `bun.lock`.
  - Job `if: github.event.pull_request.head.repo.full_name == github.repository`.
  - Concurrency per PR, not cancelled.
  - Steps:
    1. `actions/create-github-app-token` with `permission-contents: write`.
    2. Checkout `ref: ${{ github.head_ref }}` with that token, `fetch-depth: 0`, `persist-credentials: true`. This is the only job that keeps credentials; mark it `# zizmor: ignore[artipacked]` with a reason.
    3. `setup-repo` (without its own checkout: use `jdx/mise-action` directly, since `setup-repo` checks out again).
    4. `bun install --frozen-lockfile`.
    5. `nur gen --changed origin/${{ github.base_ref }}`, with the ref passed through `env`.
    6. If `git status --porcelain` is non-empty: commit as the App's bot (`<app-slug>[bot]`, from the token step's `app-slug` output) with the message `build: regenerate <dirs> sources`, then push. Otherwise print `::notice::sources up to date` and push nothing.
- [ ] **Step 2:** Verify: actionlint and zizmor clean. Locally, run the job's shell steps against a branch that bumps `@primer/octicons` in `crates/octicons/package.json` and `bun.lock`: one commit results, and a second run produces no commit.
- [ ] **Step 3:** Commit `ci: regenerate sources on dependency PRs with the release App`.

### Task 5: Release on version change (`release.yml`)

**Files:**
- Create: `.github/workflows/release.yml`
- Modify: `scripts/packs.nu`, `scripts/packs.test.nu`
- Delete: `.github/workflows/tag-release.{yml,nu}`, `.github/workflows/common.nu`

**Interfaces:**
- Produces: `unreleased-packs` (Task 2's signature). A pack is unreleased when its `Cargo.toml` version is **not** in the crates.io sparse index (`https://index.crates.io/<2>/<2>/<name>`, last-line-per-version JSON) **and** the tag `<crate>/v<version>` does not exist (`git tag -l`).
- Produces: `nur release-tags [--push]`: prints, or with `--push` creates and pushes, the tags for `unreleased-packs`.

- [ ] **Step 1: Write the failing tests** in `scripts/packs.test.nu`. `unreleased-packs` takes injectable lookups for testing: `--published: closure` (crate → list of versions) and `--tags: closure` (→ list of tags).
  - All four versions published and untagged: result is `[]`. This is the first run after migration.
  - `octicons-pack` at an unpublished version, no tag: result is `[{crate: octicons-pack, version: <v>}]`.
  - The same, with the tag `octicons-pack/v<v>` present: result is `[]`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The defaults query the sparse index with `http get` and `git tag -l '*/v*'`.
- [ ] **Step 4:** Run. Expected: PASS. Also run `nur release-tags` on the current tree. Expected: prints nothing.
- [ ] **Step 5:** `release.yml`:
  - On `push` to `main`, concurrency `release`, not cancelled.
  - The App token (`permission-contents: write`), checkout with `fetch-depth: 0` and `fetch-tags: true`, and mise.
  - `git config` identity as the App bot, then `nur release-tags --push`, pushing with the App token (`git push https://x-access-token:${TOKEN}@github.com/${REPO}.git <tags>`, with the token via `env`).
- [ ] **Step 6:** Verify actionlint/zizmor. Commit `ci: tag packs whose version is unreleased`.

### Task 6: Publish on tag (`tag.yml`)

**Files:**
- Create: `.github/workflows/tag.yml`

- [ ] **Step 1:** `tag.yml` on `push: tags: ["*/v*"]`. A first job `pack` maps the tag's crate to its `dir` (via `nur`, or `sed` over `crates/*/Cargo.toml`) and outputs `dir`, `crate`, `version`, `npm`. Then:
  - `release` (`contents: write`): `gh release create "$TAG" --title "$TAG" --verify-tag --latest=false` with the notes `Redistributes <npm> v<version>.` and a link to `https://www.npmjs.com/package/<npm>/v/<version>`. Its own job, not the org `create-release` action, because there is no changelog.
  - `crates-io` (environment `release`, `id-token: write`): `rust-lang/crates-io-auth-action` (pin from the old `rust.yml`). Skip if the sparse index has the version. Otherwise `cargo publish -p <crate>`.
  - `wheels`: `lsdocs/.github/.github/workflows/build-wheels.yml@main` with `working-directory: crates/<dir>`.
  - `publish-pypi`: as lsdocs-rst's `publish-pypi` (`skip-existing: true`).
- [ ] **Step 2:** Verify: actionlint/zizmor clean. `maturin build --release -m crates/octicons/Cargo.toml --features pyo3/abi3-py311 --interpreter 3.11` and `twine check --strict` pass locally.
- [ ] **Step 3:** Commit `ci: publish a pack from its tag`.

### Task 7: Renovate, cleanup, docs

**Files:**
- Create: `renovate.json`
- Delete: `.github/dependabot.yml`
- Modify: `README.md`, `CONTRIBUTING.md`, `crates/README.md` (release and update process, repo URLs)

- [ ] **Step 1:** `renovate.json` extends `local>lsdocs/.github`. Add four `packageRules`, one per icon npm package, each with its own `groupName` (for example `"groupName": "@primer/octicons"`). A later rule's `groupName` overrides the preset's "npm dependencies" group, so each package gets a PR of its own.
- [ ] **Step 2:** Verify: `npx --yes --package renovate -- renovate-config-validator renovate.json` passes.
- [ ] **Step 3:** Docs: describe how a release happens (merge the Renovate PR, then the tag, then publishing) in `CONTRIBUTING.md`.
- [ ] **Step 4:** Commit `build: Renovate instead of Dependabot`. Push the branch.
- [ ] **Step 5 (maintainer, in order):**
  1. Transfer the repository to `lsdocs`.
  2. Install the release App and Renovate on it, and make the `RELEASE_APP_*` org secrets available to it.
  3. Create the `release` environment (deployment rules: `main`, tags `*/v*`).
  4. Add the crates.io trusted publishers (four crates, `tag.yml`, `release`) and the PyPI ones (four projects, `tag.yml`, `release`).
  5. Open and merge the PR.
  6. Delete the `REDIST_ICONS_UPDATE` secret and the `regen-src`/`deploy` environments.
  7. After the first release, remove the `2bndy5/redist-icons` trusted publishers.
