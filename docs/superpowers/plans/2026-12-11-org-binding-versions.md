# Organization: Separate Binding Versions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Binding crates in lsdocs are versioned separately from the crates they bind, and the org docs list the three migrated repositories.

**Architecture:** Remove `version_group` from lsdocs-plugin-sdk's and lsdocs-rst's release-plz configs; the bindings keep their current versions and are bumped at least when their wrapped crate is. Update `docs/releasing.md`.

**Tech Stack:** release-plz, Markdown.

**Spec:** `docs/superpowers/specs/2026-12-10-migrate-repos-into-lsdocs-design.md` (part C).

## Global Constraints

- Branch `claude/keen-gauss-srtj3r` in each repository. lsdocs-plugin-sdk and lsdocs-rst must be attached to the session with push access first.
- Do Task 2 after the three migrations are merged, so the docs describe what exists.

## Review Focus

- lsdocs-rst bumped alone: its three bindings still get a release in the same release PR (Task 1 verification).
- No binding version changes in the diff (Task 1).

---

### Task 1: Drop `version_group` (lsdocs-plugin-sdk, lsdocs-rst)

**Files:**
- Modify: `.config/release-plz.toml` in each.

- [ ] **Step 1:** Remove every `version_group` line and the comment saying the bindings share the version. Add `# Bindings have their own versions, bumped at least when the crate they wrap is.`, plus whatever setting Task 3 of the fontsource-downloader plan found necessary for that.
- [ ] **Step 2:** Verify: on a scratch branch with a `fix:` commit in the wrapped crate, `release-plz update --config .config/release-plz.toml` bumps the wrapped crate and every binding. `git diff` of the committed change touches only `release-plz.toml`.
- [ ] **Step 3:** Commit `build: bindings keep their own versions (no version_group)`. Push.

### Task 2: `docs/releasing.md` and the Renovate preset (lsdocs/.github)

**Files:**
- Modify: `docs/releasing.md`

- [ ] **Step 1:** Replace the "binding crates share their wrapped crate's version (release-plz `version_group`)" paragraph with: each binding crate has its own version, bumped at least when the crate it wraps is.
- [ ] **Step 2:** Add redist-icons, fontsource-downloader and img-gen to the releasing repositories (the count becomes 21). Add their crates and PyPI projects to the trusted-publisher table and the published-crates list. Add a short section on redist-icons' flow: no release PR, Renovate PR → regen → merge → tag → publish.
- [ ] **Step 3:** `default.json`: no change. No lsdocs repository depends on these crates yet. Revisit when one does.
- [ ] **Step 4:** Verify: `cspell docs/releasing.md` passes (the repo's `cspell.config.yml`). Commit `docs: separate binding versions; the migrated repositories`. Push.
