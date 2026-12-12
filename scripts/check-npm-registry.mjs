/**
 * Look up one package version on the npm registry.
 *
 * The publish workflow uses this check in two places: before it builds, to
 * skip a publish when the version is already on npm, and after a hand
 * publish, to wait until the version appears.
 *
 * Usage: node scripts/check-npm-registry.mjs <name> <version> [options]
 *   --wait <seconds>      Keep looking for this long while the version is absent. Default 0 (one lookup).
 *   --interval <seconds>  Time between two lookups. Default 30.
 *   --timeout <seconds>   Time limit of one lookup. Default 20.
 *   --registry <url>      Registry URL. Default: env NPM_REGISTRY_URL, else https://registry.npmjs.org.
 * Exit 0 when the version is on the registry.
 * Exit 2 when the registry answers 404 for the version, also after the wait.
 * Exit 1 when a lookup fails: a network error, a status other than 200 and 404,
 * or an answer that names another version.
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

export const DEFAULT_REGISTRY = 'https://registry.npmjs.org';
export const DEFAULT_INTERVAL_SECONDS = 30;
export const DEFAULT_TIMEOUT_SECONDS = 20;

/**
 * Returns the URL of one version document on the registry.
 * The scope separator is encoded, as the registry expects: `@scope%2Fname`.
 *
 * @param {string} registry
 * @param {string} name
 * @param {string} version
 * @returns {string}
 */
export function versionUrl(registry, name, version) {
  const base = registry.replace(/\/+$/, '');
  const encodedName = encodeURIComponent(name).replace(/^%40/, '@');
  return `${base}/${encodedName}/${encodeURIComponent(version)}`;
}

/**
 * Makes one lookup. It never throws.
 * Returns `found` for status 200 with the right version, `absent` for status 404, `error` otherwise.
 *
 * @param {{ name: string, version: string, registry: string, timeoutSeconds: number, fetchImpl?: typeof fetch }} options
 * @returns {Promise<{ status: 'found' | 'absent' | 'error', detail: string }>}
 */
export async function lookupOnce({ name, version, registry, timeoutSeconds, fetchImpl = fetch }) {
  const url = versionUrl(registry, name, version);
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutSeconds * 1000),
    });
    if (response.status === 404) {
      return { status: 'absent', detail: `${name}@${version} is not on the registry (404)` };
    }
    if (response.status !== 200) {
      return { status: 'error', detail: `the registry answered status ${response.status} for ${url}` };
    }
    const body = await response.json();
    if (body?.version !== version) {
      return {
        status: 'error',
        detail: `the registry answered version ${body?.version} for ${name}@${version}`,
      };
    }
    return { status: 'found', detail: `${name}@${version} is on the registry` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { status: 'error', detail: `the lookup of ${url} failed: ${reason}` };
  }
}

/**
 * Looks up the version until it is found or the wait is over.
 * The last lookup decides the result, so an error at the end of the wait is an error
 * and an absent version at the end of the wait is absent.
 *
 * @param {{ name: string, version: string, registry: string, waitSeconds: number, intervalSeconds: number, timeoutSeconds: number, fetchImpl?: typeof fetch, sleep?: (ms: number) => Promise<void>, now?: () => number }} options
 * @returns {Promise<{ status: 'found' | 'absent' | 'error', detail: string, lookups: number }>}
 */
export async function checkRegistry(options) {
  const {
    waitSeconds,
    intervalSeconds,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
  } = options;
  const deadline = now() + waitSeconds * 1000;
  let lookups = 0;
  for (;;) {
    const result = await lookupOnce(options);
    lookups += 1;
    if (result.status === 'found') return { ...result, lookups };
    if (now() + intervalSeconds * 1000 > deadline) return { ...result, lookups };
    await sleep(intervalSeconds * 1000);
  }
}

/**
 * Reads a number of seconds from a command-line value.
 *
 * @param {string | undefined} value
 * @param {number} fallback
 * @param {string} flag
 * @returns {number}
 */
function seconds(value, fallback, flag) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${flag} must be a number of seconds that is 0 or more, got ${JSON.stringify(value)}`);
  }
  return parsed;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      wait: { type: 'string' },
      interval: { type: 'string' },
      timeout: { type: 'string' },
      registry: { type: 'string' },
    },
  });
  const [name, version] = positionals;
  if (!name || !version) {
    console.error('Usage: node scripts/check-npm-registry.mjs <name> <version> [--wait s] [--interval s] [--timeout s] [--registry url]');
    process.exit(1);
  }
  const result = await checkRegistry({
    name,
    version,
    registry: values.registry ?? process.env.NPM_REGISTRY_URL ?? DEFAULT_REGISTRY,
    waitSeconds: seconds(values.wait, 0, '--wait'),
    intervalSeconds: seconds(values.interval, DEFAULT_INTERVAL_SECONDS, '--interval'),
    timeoutSeconds: seconds(values.timeout, DEFAULT_TIMEOUT_SECONDS, '--timeout'),
  });
  const note = `${result.detail} (${result.lookups} lookup${result.lookups === 1 ? '' : 's'})`;
  if (result.status === 'found') {
    console.log(note);
    process.exit(0);
  }
  if (result.status === 'absent') {
    console.log(note);
    process.exit(2);
  }
  console.error(note);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
