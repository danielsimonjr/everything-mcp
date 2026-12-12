/**
 * Unit tests for the npm registry lookup (scripts/check-npm-registry.mjs).
 *
 * The publish workflow reads the exit code of this script: 0 when the version
 * is on npm, 2 when it is absent, 1 when the lookup fails. The tests use a
 * fake fetch and a fake clock, plus a local HTTP server for the command line.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
// @ts-expect-error - plain ES module without declarations
import { checkRegistry, lookupOnce, versionUrl } from "./check-npm-registry.mjs";

interface CheckOptions {
  name: string;
  version: string;
  registry: string;
  timeoutSeconds: number;
  waitSeconds: number;
  intervalSeconds: number;
  fetchImpl: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("./check-npm-registry.mjs", import.meta.url));

function reply(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })) as unknown as typeof fetch;
}

const base = { name: "@scope/tool", version: "1.2.3", registry: "https://registry.test", timeoutSeconds: 5 };

describe("versionUrl", () => {
  test("encodes the scope separator and keeps the at sign", () => {
    expect(versionUrl("https://registry.test", "@scope/tool", "1.2.3")).toBe(
      "https://registry.test/@scope%2Ftool/1.2.3",
    );
  });

  test("removes trailing slashes of the registry URL", () => {
    expect(versionUrl("https://registry.test//", "tool", "1.0.0")).toBe("https://registry.test/tool/1.0.0");
  });
});

describe("lookupOnce", () => {
  test("returns found for status 200 with the asked version", async () => {
    const result = await lookupOnce({ ...base, fetchImpl: reply(200, { version: "1.2.3" }) });
    expect(result.status).toBe("found");
  });

  test("returns absent for status 404", async () => {
    const result = await lookupOnce({ ...base, fetchImpl: reply(404, { error: "not found" }) });
    expect(result.status).toBe("absent");
  });

  test("returns error for a status that is not 200 or 404", async () => {
    const result = await lookupOnce({ ...base, fetchImpl: reply(503, {}) });
    expect(result.status).toBe("error");
    expect(result.detail).toContain("503");
  });

  test("returns error when the answer names another version", async () => {
    const result = await lookupOnce({ ...base, fetchImpl: reply(200, { version: "9.9.9" }) });
    expect(result.status).toBe("error");
    expect(result.detail).toContain("9.9.9");
  });

  test("returns error, and does not throw, when the network fails", async () => {
    const failing = (async () => {
      throw new Error("socket hang up");
    }) as unknown as typeof fetch;
    const result = await lookupOnce({ ...base, fetchImpl: failing });
    expect(result.status).toBe("error");
    expect(result.detail).toContain("socket hang up");
  });
});

describe("checkRegistry", () => {
  /** A fetch that returns the given statuses in order, and a clock that only sleep moves. */
  function scripted(statuses: number[]): { options: CheckOptions; sleeps: number[] } {
    let call = 0;
    let clock = 0;
    const sleeps: number[] = [];
    const fetchImpl = (async () => {
      const status = statuses[Math.min(call, statuses.length - 1)];
      call += 1;
      return new Response(JSON.stringify(status === 200 ? { version: "1.2.3" } : {}), { status });
    }) as unknown as typeof fetch;
    return {
      sleeps,
      options: {
        ...base,
        waitSeconds: 0,
        intervalSeconds: 30,
        fetchImpl,
        now: () => clock,
        sleep: async (ms: number) => {
          sleeps.push(ms);
          clock += ms;
        },
      },
    };
  }

  test("makes one lookup when the wait is 0", async () => {
    const { options, sleeps } = scripted([404]);
    const result = await checkRegistry(options);
    expect(result).toMatchObject({ status: "absent", lookups: 1 });
    expect(sleeps).toEqual([]);
  });

  test("stops at the first lookup that finds the version", async () => {
    const { options, sleeps } = scripted([404, 404, 200]);
    const result = await checkRegistry({ ...options, waitSeconds: 600 });
    expect(result).toMatchObject({ status: "found", lookups: 3 });
    expect(sleeps).toEqual([30000, 30000]);
  });

  test("returns absent when the version does not appear before the end of the wait", async () => {
    const { options } = scripted([404]);
    const result = await checkRegistry({ ...options, waitSeconds: 60 });
    expect(result).toMatchObject({ status: "absent", lookups: 3 });
  });

  test("keeps looking after an error and finds the version", async () => {
    const { options } = scripted([503, 200]);
    const result = await checkRegistry({ ...options, waitSeconds: 60 });
    expect(result).toMatchObject({ status: "found", lookups: 2 });
  });

  test("returns error when the last lookup of the wait is an error", async () => {
    const { options } = scripted([404, 503]);
    const result = await checkRegistry({ ...options, waitSeconds: 30 });
    expect(result).toMatchObject({ status: "error", lookups: 2 });
  });
});

describe("command line", () => {
  let server: Server;
  let registry: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader("content-type", "application/json");
      if (request.url === "/@scope%2Ftool/1.2.3") {
        response.end(JSON.stringify({ version: "1.2.3" }));
      } else if (request.url === "/@scope%2Ftool/2.0.0") {
        response.statusCode = 404;
        response.end("{}");
      } else {
        response.statusCode = 500;
        response.end("{}");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function exitCode(args: string[]): Promise<number> {
    try {
      await run("node", [SCRIPT, ...args]);
      return 0;
    } catch (error) {
      return (error as { code: number }).code;
    }
  }

  test("exits 0 when the version is on the registry", async () => {
    expect(await exitCode(["@scope/tool", "1.2.3", "--registry", registry])).toBe(0);
  });

  test("exits 2 when the version is absent", async () => {
    expect(await exitCode(["@scope/tool", "2.0.0", "--registry", registry])).toBe(2);
  });

  test("exits 1 when the registry fails", async () => {
    expect(await exitCode(["@scope/tool", "3.0.0", "--registry", registry])).toBe(1);
  });

  test("exits 1 when the arguments are wrong", async () => {
    expect(await exitCode(["@scope/tool"])).toBe(1);
    expect(await exitCode(["@scope/tool", "1.2.3", "--wait", "soon", "--registry", registry])).toBe(1);
  });
});
