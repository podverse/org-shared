import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

const semverPattern = /^\d+\.\d+\.\d+$/;

export function isSemver(version) {
  return semverPattern.test(version);
}

// A 0.0.0 prerelease reserves the npm name. It is not a release.
export function coerceNpmVersion(version) {
  if (typeof version !== 'string') return { known: false, version: null };
  if (isSemver(version)) return { known: true, version };
  if (version.startsWith('0.0.0-')) return { known: true, version: null };
  return { known: false, version: null };
}

function parts(version) {
  return version.split('.').map((part) => Number(part));
}

export function compareSemver(left, right) {
  const a = parts(left);
  const b = parts(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

export function bumpPatch(version) {
  const [major, minor, patch] = parts(version);
  return `${major}.${minor}.${patch + 1}`;
}

// Files that do not ship stay off the release. test/, markdown, and stories.
export function isPublishChange(relativePath) {
  const path = relativePath.replaceAll('\\', '/');
  if (path.startsWith('test/')) return false;
  if (path.endsWith('.md')) return false;
  const fileName = path.slice(path.lastIndexOf('/') + 1);
  if (fileName.includes('.stories.')) return false;
  return true;
}

// null means the range is not one this check understands.
export function satisfiesRange(range, version) {
  if (!isSemver(version)) return null;
  if (range.startsWith('^')) {
    const base = range.slice(1);
    if (!isSemver(base)) return null;
    if (compareSemver(version, base) < 0) return false;
    const [major, minor, patch] = parts(base);
    const [versionMajor, versionMinor, versionPatch] = parts(version);
    if (major > 0) return versionMajor === major;
    if (minor > 0) return versionMajor === 0 && versionMinor === minor;
    return versionMajor === 0 && versionMinor === 0 && versionPatch === patch;
  }
  if (range.startsWith('~')) {
    const base = range.slice(1);
    if (!isSemver(base)) return null;
    if (compareSemver(version, base) < 0) return false;
    const [major, minor] = parts(base);
    const [versionMajor, versionMinor] = parts(version);
    return versionMajor === major && versionMinor === minor;
  }
  if (isSemver(range)) return range === version;
  return null;
}

function orderReleases(chosen, packages, errors) {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const pending = new Map(chosen.map((release) => [release.name, release]));
  const depsOf = new Map();
  for (const release of chosen) {
    const deps = byName
      .get(release.name)
      .dependencies.map((dep) => dep.name)
      .filter((name) => pending.has(name));
    depsOf.set(release.name, deps);
  }

  const ordered = [];
  const ready = [...depsOf.entries()]
    .filter(([, deps]) => deps.length === 0)
    .map(([name]) => name)
    .sort();

  while (ready.length > 0) {
    const name = ready.shift();
    ordered.push(pending.get(name));
    for (const [other, deps] of depsOf) {
      const index = deps.indexOf(name);
      if (index === -1) continue;
      deps.splice(index, 1);
      if (
        deps.length === 0 &&
        !ordered.some((release) => release.name === other) &&
        !ready.includes(other)
      ) {
        ready.push(other);
        ready.sort();
      }
    }
  }

  if (ordered.length !== chosen.length) {
    errors.push('Package dependencies form a cycle. Publishing needs an order.');
    return [];
  }
  return ordered;
}

export function planReleases(packages) {
  const errors = [];
  for (const pkg of packages) {
    if (pkg.name !== `@podverse/org-${pkg.dir}`) {
      errors.push(`${pkg.dir} package name must be @podverse/org-${pkg.dir}.`);
    }
    for (const field of ['version', 'npmVersion', 'baseVersion']) {
      const value = pkg[field];
      if (value === null) continue;
      if (!isSemver(value)) {
        errors.push(`${pkg.name} ${field} must be X.Y.Z (got: ${value}).`);
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors, releases: [] };

  const chosen = [];
  for (const pkg of packages) {
    const aboveNpm = pkg.npmVersion === null || compareSemver(pkg.version, pkg.npmVersion) > 0;
    const versionEdited = pkg.baseVersion !== null && pkg.version !== pkg.baseVersion;
    if (versionEdited && !aboveNpm) {
      errors.push(
        `${pkg.name} version ${pkg.version} is not above npm ${pkg.npmVersion}. ` +
          `Leave version unchanged for a patch, or set it above ${pkg.npmVersion}.`,
      );
      continue;
    }
    if (aboveNpm && pkg.npmVersion !== null) {
      chosen.push({ name: pkg.name, dir: pkg.dir, version: pkg.version, reason: 'explicit' });
    } else if (aboveNpm && (pkg.changed || pkg.baseVersion === null)) {
      chosen.push({ name: pkg.name, dir: pkg.dir, version: pkg.version, reason: 'initial' });
    } else if (pkg.changed) {
      if (pkg.npmVersion === null) {
        errors.push(`${pkg.name} changed but has no npm version to patch.`);
      } else {
        chosen.push({
          name: pkg.name,
          dir: pkg.dir,
          version: bumpPatch(pkg.npmVersion),
          reason: 'patch',
        });
      }
    }
  }

  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const releaseVersion = new Map(chosen.map((release) => [release.name, release.version]));
  for (const pkg of packages) {
    for (const dep of pkg.dependencies) {
      const target = byName.get(dep.name);
      if (target === undefined) {
        errors.push(`${pkg.name} depends on ${dep.name}, which is not a package in this repo.`);
        continue;
      }
      const version = releaseVersion.get(dep.name) ?? target.npmVersion ?? target.version;
      const allowed = satisfiesRange(dep.range, version);
      if (allowed === null) {
        errors.push(
          `${pkg.name} depends on ${dep.name} with range ${dep.range}, which this check does not understand. ` +
            'Use a caret, tilde, or exact X.Y.Z range.',
        );
      } else if (!allowed) {
        errors.push(
          `${pkg.name} depends on ${dep.name}@${dep.range}, which does not allow ${version}. ` +
            'Update the range in the same pull request.',
        );
      }
    }
  }

  const ordered = orderReleases(chosen, packages, errors);
  if (errors.length > 0) return { ok: false, errors, releases: [] };
  return { ok: true, errors: [], releases: ordered };
}

function git(args) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function errorText(error) {
  if (typeof error !== 'object' || error === null || !('stderr' in error)) return '';
  const { stderr } = error;
  if (typeof stderr === 'string') return stderr;
  if (stderr instanceof Buffer) return stderr.toString('utf8');
  return '';
}

function npmLatest(name) {
  try {
    const out = execFileSync('npm', ['view', name, 'version', '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = JSON.parse(out);
    const coerced = coerceNpmVersion(parsed);
    if (!coerced.known) {
      throw new Error(`npm view ${name} returned ${out.trim()}.`);
    }
    return coerced.version;
  } catch (error) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    const text = errorText(error);
    if (status === 1 && (text.includes('E404') || text.includes('404'))) return null;
    throw error;
  }
}

function showPackageVersion(ref, dir) {
  try {
    const text = execFileSync('git', ['-C', root, 'show', `${ref}:packages/${dir}/package.json`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = JSON.parse(text);
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

function latestTag(dir) {
  const out = git(['tag', '-l', `org-${dir}-v*`, '--sort=-v:refname']);
  if (out === '') return null;
  return out.split('\n')[0];
}

function publishFilesChanged(dir, tag) {
  const args = tag
    ? ['diff', '--name-only', tag, 'HEAD', '--', `packages/${dir}`]
    : ['ls-files', '--', `packages/${dir}`];
  const out = git(args);
  if (out === '') return false;
  const prefix = `packages/${dir}/`;
  return out
    .split('\n')
    .some((file) => file.startsWith(prefix) && isPublishChange(file.slice(prefix.length)));
}

function packageTouched(dir, base) {
  return git(['diff', '--name-only', base, 'HEAD', '--', `packages/${dir}`]) !== '';
}

function readPackages(base) {
  const dirs = readdirSync(resolve(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const manifests = dirs.map((dir) => {
    const manifestPath = resolve(root, 'packages', dir, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return { dir, manifest };
  });
  const names = new Set(manifests.map((entry) => entry.manifest.name));

  return manifests.map(({ dir, manifest }) => {
    const declared = manifest.dependencies ?? {};
    const dependencies = Object.entries(declared)
      .filter(([name]) => names.has(name))
      .map(([name, range]) => ({ name, range: String(range) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const tag = latestTag(dir);
    return {
      name: manifest.name,
      dir,
      version: manifest.version,
      npmVersion: npmLatest(manifest.name),
      baseVersion: showPackageVersion(base, dir),
      changed: publishFilesChanged(dir, tag),
      touched: packageTouched(dir, base),
      dependencies,
    };
  });
}

function buildOrder(packages) {
  const chosen = packages.map((pkg) => ({
    name: pkg.name,
    dir: pkg.dir,
    version: pkg.version,
    reason: 'order',
  }));
  return orderReleases(chosen, packages, []).map((release) => release.name);
}

export function planFromGit(base) {
  const packages = readPackages(base);
  const planned = planReleases(packages);
  const order = buildOrder(packages);
  const touchedNames = new Set(packages.filter((pkg) => pkg.touched).map((pkg) => pkg.name));
  const touched = order.filter((name) => touchedNames.has(name));
  return { ...planned, touched };
}

function main() {
  const baseIndex = process.argv.indexOf('--base');
  const base = process.argv[baseIndex + 1];
  if (baseIndex === -1 || base === undefined) {
    process.stderr.write('Usage: node scripts/publish/plan-releases.mjs --base <git-ref>\n');
    process.exit(1);
  }

  const result = planFromGit(base);
  if (result.ok && result.releases.length === 0) {
    process.stderr.write('No packages to publish.\n');
  }
  for (const release of result.releases) {
    process.stderr.write(`${release.name}@${release.version} (${release.reason})\n`);
  }
  for (const error of result.errors) {
    process.stderr.write(`${error}\n`);
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(result.ok ? 0 : 1);
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href) {
  main();
}
