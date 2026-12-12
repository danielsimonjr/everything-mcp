/**
 * Fail when sbom.json describes another version of the package than package.json.
 *
 * `sbom.json` is a CycloneDX bill of materials. Its root component names this
 * package and its version in three fields: `version`, `bom-ref` and `purl`.
 * A release bumps package.json. The file then describes an old release until
 * `bun run sbom` writes it again. This check finds that state.
 *
 * Usage: node scripts/check-sbom-version.mjs [sbom-path] [package-path]
 *   Both paths are optional. They default to sbom.json and package.json in the repository root.
 * Exit 0 when the three fields match package.json, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Returns the version at the end of a package URL, or null when the URL has no version.
 * The URL `pkg:npm/%40scope/name@1.2.3?vcs_url=x` returns `1.2.3`.
 *
 * @param {string} purl
 * @returns {string | null}
 */
export function versionFromPurl(purl) {
  if (typeof purl !== 'string') return null;
  const path = purl.split('?')[0].split('#')[0];
  const at = path.lastIndexOf('@');
  if (at < 0 || at === path.length - 1) return null;
  // An `@` that starts a percent-encoded scope is not a version separator.
  if (path.slice(0, at).endsWith('/')) return null;
  return path.slice(at + 1);
}

/**
 * Compares the root component of a CycloneDX bill of materials with package.json.
 * Returns the list of differences. An empty list means the file describes the package.
 *
 * @param {any} sbom The parsed sbom.json.
 * @param {{ name: string, version: string }} pkg The parsed package.json.
 * @returns {string[]}
 */
export function sbomMismatches(sbom, pkg) {
  const component = sbom?.metadata?.component;
  if (sbom?.bomFormat !== 'CycloneDX') return ['bomFormat is not CycloneDX'];
  if (!component || typeof component !== 'object') return ['metadata.component is missing'];

  const problems = [];
  const name = component.group ? `${component.group}/${component.name}` : component.name;
  if (name !== pkg.name) {
    problems.push(`component name is ${name}, package.json name is ${pkg.name}`);
  }
  if (component.version !== pkg.version) {
    problems.push(`component version is ${component.version}, package.json version is ${pkg.version}`);
  }
  const expectedRef = `${pkg.name}@${pkg.version}`;
  if (component['bom-ref'] !== expectedRef) {
    problems.push(`component bom-ref is ${component['bom-ref']}, expected ${expectedRef}`);
  }
  const purlVersion = versionFromPurl(component.purl);
  if (purlVersion !== pkg.version) {
    problems.push(`component purl version is ${purlVersion}, package.json version is ${pkg.version}`);
  }
  return problems;
}

function main() {
  const sbomPath = process.argv[2] ?? new URL('../sbom.json', import.meta.url);
  const packagePath = process.argv[3] ?? new URL('../package.json', import.meta.url);
  const sbom = JSON.parse(readFileSync(sbomPath, 'utf8'));
  const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
  const problems = sbomMismatches(sbom, pkg);
  if (problems.length > 0) {
    console.error(`sbom.json does not describe package.json ${pkg.version}:`);
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('Run `bun install --frozen-lockfile` and then `bun run sbom` to write sbom.json again.');
    process.exit(1);
  }
  console.log(`sbom.json describes ${pkg.name}@${pkg.version}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
