// Makes the npm packages for a crate's executables from cargo-binstall
// archives (build-bin.yml's `<package>-<target>.tar.gz` / `.zip`): one
// package per platform holding the binaries, and a main package with one
// `bin` entry per binary, each a small launcher that finds the platform
// package and runs its binary with the same arguments, stdio and exit code.
// `--binary` names one executable, or several separated by spaces. Packs
// them all with `npm pack`.
//
//   node pack.mjs --binary lsdocs-parser-rst --name @lsdocs/parser-rst \
//     --version 0.3.1 --archives dist --out packages \
//     --repository https://github.com/lsdocs/lsdocs-rst

import { execFileSync, execSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

// Rust target -> the npm platform package's suffix and its os/cpu/libc.
const PLATFORMS = {
  "x86_64-pc-windows-msvc": { suffix: "win32-x64", os: "win32", cpu: "x64" },
  "aarch64-pc-windows-msvc": { suffix: "win32-arm64", os: "win32", cpu: "arm64" },
  "x86_64-apple-darwin": { suffix: "darwin-x64", os: "darwin", cpu: "x64" },
  "aarch64-apple-darwin": { suffix: "darwin-arm64", os: "darwin", cpu: "arm64" },
  "x86_64-unknown-linux-gnu": { suffix: "linux-x64-gnu", os: "linux", cpu: "x64", libc: "glibc" },
  "aarch64-unknown-linux-gnu": { suffix: "linux-arm64-gnu", os: "linux", cpu: "arm64", libc: "glibc" },
  "x86_64-unknown-linux-musl": { suffix: "linux-x64-musl", os: "linux", cpu: "x64", libc: "musl" },
};

const { values: opts } = parseArgs({
  options: {
    binary: { type: "string" },
    name: { type: "string" },
    version: { type: "string" },
    archives: { type: "string" },
    out: { type: "string" },
    repository: { type: "string" },
    license: { type: "string", default: "Apache-2.0 OR MIT" },
  },
});
for (const key of ["binary", "name", "version", "archives", "out", "repository"]) {
  if (!opts[key]) {
    console.error(`pack.mjs: --${key} is required`);
    process.exit(2);
  }
}

const binaries = opts.binary.split(/\s+/).filter(Boolean);
const out = resolve(opts.out);
const work = mkdtempSync(join(tmpdir(), "npm-bin-"));
mkdirSync(out, { recursive: true });
const common = {
  version: opts.version,
  license: opts.license,
  repository: { type: "git", url: `git+${opts.repository}.git` },
};

function extract(archive, dest) {
  mkdirSync(dest, { recursive: true });
  if (archive.endsWith(".zip")) {
    try {
      execFileSync("unzip", ["-q", archive, "-d", dest], { stdio: "inherit" });
    } catch {
      // bsdtar (Windows, macOS) reads zip too.
      execFileSync("tar", ["-xf", archive, "-C", dest], { stdio: "inherit" });
    }
  } else {
    execFileSync("tar", ["-xzf", archive, "-C", dest], { stdio: "inherit" });
  }
}

function pack(dir) {
  if (process.platform === "win32") {
    // npm is npm.cmd there, which only a shell runs.
    execSync(`npm pack --pack-destination "${out}"`, { cwd: dir, stdio: "inherit" });
  } else {
    execFileSync("npm", ["pack", "--pack-destination", out], { cwd: dir, stdio: "inherit" });
  }
}

const optional = {};
const suffixes = {};
for (const file of readdirSync(opts.archives)) {
  const target = Object.keys(PLATFORMS).find(
    (t) => file.endsWith(`-${t}.tar.gz`) || file.endsWith(`-${t}.zip`),
  );
  if (!target) continue;
  const platform = PLATFORMS[target];
  const unpacked = join(work, "unpacked", target);
  extract(resolve(opts.archives, file), unpacked);
  const name = `${opts.name}-${platform.suffix}`;
  const dir = join(work, "packages", platform.suffix);
  mkdirSync(join(dir, "bin"), { recursive: true });
  for (const binary of binaries) {
    const exe = platform.os === "win32" ? `${binary}.exe` : binary;
    copyFileSync(join(unpacked, exe), join(dir, "bin", exe));
    chmodSync(join(dir, "bin", exe), 0o755);
  }
  const pkg = {
    name,
    ...common,
    description: `The ${binaries.join(", ")} ${binaries.length > 1 ? "binaries" : "binary"} for ${platform.suffix}.`,
    os: [platform.os],
    cpu: [platform.cpu],
    ...(platform.libc ? { libc: [platform.libc] } : {}),
    files: ["bin"],
    preferUnplugged: true,
  };
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
  pack(dir);
  optional[name] = opts.version;
  suffixes[`${platform.os}-${platform.cpu}${platform.libc ? `-${platform.libc}` : ""}`] = platform.suffix;
}
if (Object.keys(optional).length === 0) {
  console.error(`pack.mjs: no archive in ${opts.archives} names a known target`);
  process.exit(1);
}

const launcher = (binary) => `#!/usr/bin/env node
// Runs the ${binary} binary of this platform's package.
"use strict";
const { spawnSync } = require("node:child_process");
const NAME = ${JSON.stringify(opts.name)};
const BIN = ${JSON.stringify(binary)};
const SUFFIXES = ${JSON.stringify(suffixes)};
function musl() {
  const report = process.report && process.report.getReport();
  return !(report && report.header && report.header.glibcVersionRuntime);
}
const base = process.platform + "-" + process.arch;
// A static musl binary runs on glibc too, so glibc falls back to musl; a
// glibc binary does not run on musl.
const keys = process.platform === "linux"
  ? (musl() ? [base + "-musl"] : [base + "-glibc", base + "-musl"])
  : [base];
const exe = process.platform === "win32" ? BIN + ".exe" : BIN;
let path;
for (const key of keys) {
  if (!SUFFIXES[key]) continue;
  try {
    path = require.resolve(NAME + "-" + SUFFIXES[key] + "/bin/" + exe);
    break;
  } catch {}
}
if (!path) {
  console.error(BIN + ": no binary for " + keys[0] + " (install " + NAME + " again, with optional dependencies)");
  process.exit(1);
}
const run = spawnSync(path, process.argv.slice(2), { stdio: "inherit" });
if (run.error) {
  console.error(BIN + ": " + run.error.message);
  process.exit(1);
}
if (run.signal) process.kill(process.pid, run.signal);
process.exit(run.status === null ? 1 : run.status);
`;
const main = join(work, "packages", "main");
mkdirSync(join(main, "bin"), { recursive: true });
const bin = {};
for (const binary of binaries) {
  writeFileSync(join(main, "bin", `${binary}.js`), launcher(binary));
  bin[binary] = `bin/${binary}.js`;
}
const pkg = {
  name: opts.name,
  ...common,
  description: `The ${binaries.join(", ")} ${binaries.length > 1 ? "executables" : "executable"}.`,
  bin,
  files: ["bin"],
  engines: { node: ">=18" },
  optionalDependencies: optional,
};
writeFileSync(join(main, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
pack(main);
console.log(`packed ${Object.keys(optional).length + 1} packages into ${out}`);
