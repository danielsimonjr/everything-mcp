/**
 * Unit tests for the sbom.json version gate (scripts/check-sbom-version.mjs).
 *
 * The gate fails when the root component of sbom.json names another version
 * than package.json. The tests also run the committed sbom.json against the
 * committed package.json, so a release that skips `bun run sbom` fails here.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
// @ts-expect-error - plain ES module without declarations
import { sbomMismatches, versionFromPurl } from "./check-sbom-version.mjs";

const pkg = { name: "@scope/tool", version: "2.0.0" };

function sbomFor(version: string): Record<string, unknown> {
  return {
    bomFormat: "CycloneDX",
    metadata: {
      component: {
        name: "tool",
        group: "@scope",
        version,
        "bom-ref": `@scope/tool@${version}`,
        purl: `pkg:npm/%40scope/tool@${version}?vcs_url=git%2Bhttps%3A%2F%2Fexample.test%2Ftool.git`,
      },
    },
  };
}

describe("versionFromPurl", () => {
  test("reads the version before the query string", () => {
    expect(versionFromPurl("pkg:npm/%40scope/tool@1.2.3?vcs_url=x")).toBe("1.2.3");
  });

  test("reads a version when there is no query string", () => {
    expect(versionFromPurl("pkg:npm/tool@1.2.3")).toBe("1.2.3");
  });

  test("returns null when there is no version", () => {
    expect(versionFromPurl("pkg:npm/tool")).toBeNull();
    expect(versionFromPurl("pkg:npm/tool@")).toBeNull();
    expect(versionFromPurl(undefined as unknown as string)).toBeNull();
  });
});

describe("sbomMismatches", () => {
  test("accepts a file that names the package version in all three fields", () => {
    expect(sbomMismatches(sbomFor("2.0.0"), pkg)).toEqual([]);
  });

  test("reports a stale version in all three fields", () => {
    const problems: string[] = sbomMismatches(sbomFor("1.0.0"), pkg);
    expect(problems).toHaveLength(3);
    expect(problems.join("\n")).toContain("component version is 1.0.0");
    expect(problems.join("\n")).toContain("bom-ref");
    expect(problems.join("\n")).toContain("purl version is 1.0.0");
  });

  test("reports a file whose version field was edited alone", () => {
    const sbom = sbomFor("1.0.0") as { metadata: { component: { version: string } } };
    sbom.metadata.component.version = "2.0.0";
    const problems: string[] = sbomMismatches(sbom, pkg);
    expect(problems).toHaveLength(2);
    expect(problems.join("\n")).toContain("bom-ref");
    expect(problems.join("\n")).toContain("purl");
  });

  test("reports another package name", () => {
    const sbom = sbomFor("2.0.0") as { metadata: { component: { name: string } } };
    sbom.metadata.component.name = "other";
    expect(sbomMismatches(sbom, pkg).join("\n")).toContain("component name is @scope/other");
  });

  test("reports a file that is not a CycloneDX document", () => {
    expect(sbomMismatches({ bomFormat: "SPDX" }, pkg)).toEqual(["bomFormat is not CycloneDX"]);
  });

  test("reports a file with no root component", () => {
    expect(sbomMismatches({ bomFormat: "CycloneDX", metadata: {} }, pkg)).toEqual([
      "metadata.component is missing",
    ]);
  });
});

describe("committed sbom.json", () => {
  test("describes the version in package.json", () => {
    const sbom = JSON.parse(readFileSync(new URL("../sbom.json", import.meta.url), "utf8"));
    const committed = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(sbomMismatches(sbom, committed)).toEqual([]);
  });
});
