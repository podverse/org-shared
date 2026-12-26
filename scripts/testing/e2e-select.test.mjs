import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ManifestError,
  globToRegExp,
  loadManifest,
  matchGlob,
  selectAuto,
  selectExplicit,
  validateManifest,
} from "./e2e-select.mjs";

const SCRIPT_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "e2e-select.mjs",
);

function fixtureManifest() {
  return {
    schemaVersion: 1,
    deviceCloudManifest: "scripts/ci/device-cloud-manifest.json",
    caps: {
      webSpecs: 2,
      managementWebSpecs: 1,
      mobileFlowsPerPlatform: 2,
      totalSelectors: 5,
    },
    suites: {
      web: { specRoot: "apps/web/e2e", specSuffix: ".spec.ts" },
      "management-web": {
        specRoot: "apps/management-web/e2e",
        specSuffix: ".spec.ts",
      },
      mobile: {
        flowRoot: "apps/mobile/e2e",
        platforms: {
          ios: { deviceRef: "ios-standard" },
          android: { deviceRef: "android-standard" },
        },
        optInFlows: ["tablet"],
      },
    },
    smoke: {
      web: ["apps/web/e2e/smoke.spec.ts"],
      managementWeb: ["apps/management-web/e2e/smoke.spec.ts"],
      mobileFlows: ["hello-world"],
    },
    docsOnlyPaths: ["docs/**", "**/*.md", "LICENSE"],
    areas: [
      {
        id: "web-player",
        tags: ["playback"],
        paths: ["apps/web/src/components/MediaPlayer/**"],
        web: ["apps/web/e2e/player.spec.ts"],
        mobileFlows: ["player-screen"],
      },
      {
        id: "management-admins",
        tags: ["management"],
        paths: ["apps/management-web/src/app/(management)/admins/**"],
        managementWeb: ["apps/management-web/e2e/admins.spec.ts"],
      },
      {
        id: "shared-ui",
        requiresExplicit: true,
        tags: ["shared"],
        paths: ["packages/ui/**"],
        web: ["apps/web/e2e/smoke.spec.ts"],
        managementWeb: ["apps/management-web/e2e/smoke.spec.ts"],
        mobileFlows: ["hello-world"],
      },
      {
        id: "web-many",
        paths: ["apps/web/src/many/**"],
        web: [
          "apps/web/e2e/a.spec.ts",
          "apps/web/e2e/b.spec.ts",
          "apps/web/e2e/c.spec.ts",
        ],
      },
      {
        id: "ios-native",
        paths: ["apps/mobile/ios/**"],
        mobileFlows: ["hello-world"],
        mobilePlatforms: ["ios"],
      },
    ],
  };
}

function makeFixtureRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-select-"));
  const files = [
    "apps/web/e2e/smoke.spec.ts",
    "apps/web/e2e/player.spec.ts",
    "apps/web/e2e/a.spec.ts",
    "apps/web/e2e/b.spec.ts",
    "apps/web/e2e/c.spec.ts",
    "apps/web/src/components/MediaPlayer/Play.tsx",
    "apps/management-web/e2e/smoke.spec.ts",
    "apps/management-web/e2e/admins.spec.ts",
    "apps/mobile/e2e/hello-world.yaml",
    "apps/mobile/e2e/api-health.yaml",
    "apps/mobile/e2e/player-screen.yaml",
    "apps/mobile/e2e/tablet.yaml",
  ];
  for (const file of files) {
    const full = path.join(root, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, "fixture\n");
  }
  return root;
}

test("glob matching supports recursive segments, single-segment stars, and question marks", () => {
  assert.ok(matchGlob("**/*.md", "README.md"));
  assert.ok(matchGlob("**/*.md", "docs/testing/ON-DEMAND-E2E.md"));
  assert.equal(matchGlob("**/*.md", "docs/testing/ON-DEMAND-E2E.mdx"), false);
  assert.ok(
    matchGlob(
      "apps/web/src/components/MediaPlayer/**",
      "apps/web/src/components/MediaPlayer/Buttons/Play.tsx",
    ),
  );
  assert.equal(
    matchGlob("apps/web/e2e/*.spec.ts", "apps/web/e2e/nested/a.spec.ts"),
    false,
  );
  assert.ok(globToRegExp("apps/a?c/file.ts").test("apps/abc/file.ts"));
});

test("validateManifest rejects duplicate area ids and non-positive caps", () => {
  const duplicate = fixtureManifest();
  duplicate.areas.push({ ...duplicate.areas[0] });
  assert.throws(
    () => validateManifest(duplicate),
    (error) => {
      assert.ok(error instanceof ManifestError);
      assert.match(error.message, /Duplicate area id/);
      return true;
    },
  );

  const zeroCap = fixtureManifest();
  zeroCap.caps.webSpecs = 0;
  assert.throws(
    () => validateManifest(zeroCap),
    (error) => {
      assert.ok(error instanceof ManifestError);
      assert.match(error.message, /webSpecs/);
      return true;
    },
  );
});

test("auto selection maps web paths to web specs and mobile flows on every platform", () => {
  const result = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["apps/web/src/components/MediaPlayer/Buttons/Play.tsx"],
  });
  assert.equal(result.status, "selected");
  assert.equal(result.command, "auto");
  assert.deepEqual(result.suites, [
    {
      suite: "web",
      platform: null,
      selectors: ["apps/web/e2e/player.spec.ts"],
    },
    { suite: "mobile", platform: "android", selectors: ["player-screen"] },
    { suite: "mobile", platform: "ios", selectors: ["player-screen"] },
  ]);
  assert.deepEqual(result.matchedAreas, ["web-player"]);
  assert.deepEqual(result.tags, ["playback"]);
});

test("auto selection maps management-web paths and respects platform-specific mobile areas", () => {
  const management = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: [
      "apps/management-web/src/app/(management)/admins/[id]/page.tsx",
    ],
  });
  assert.equal(management.status, "selected");
  assert.deepEqual(management.suites, [
    {
      suite: "management-web",
      platform: null,
      selectors: ["apps/management-web/e2e/admins.spec.ts"],
    },
  ]);

  const iosOnly = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["apps/mobile/ios/Podfile"],
  });
  assert.equal(iosOnly.status, "selected");
  assert.deepEqual(iosOnly.suites, [
    { suite: "mobile", platform: "ios", selectors: ["hello-world"] },
  ]);
});

test("plan selection resolves the same suites without marking that anything runs", () => {
  const result = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["apps/web/src/components/MediaPlayer/Play.tsx"],
    command: "plan",
  });
  assert.equal(result.command, "plan");
  assert.equal(result.status, "selected");
  assert.equal(result.suites[0].selectors[0], "apps/web/e2e/player.spec.ts");
});

test("docs-only and empty changes return no-tests reasons instead of selecting a suite", () => {
  const docsOnly = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["README.md", "docs/testing/ON-DEMAND-E2E.md", "LICENSE"],
  });
  assert.deepEqual(docsOnly, {
    schemaVersion: 1,
    command: "auto",
    status: "no-tests",
    reason: "docs-only",
    suites: [],
  });

  const empty = selectAuto({ manifest: fixtureManifest(), changedFiles: [] });
  assert.equal(empty.status, "no-tests");
  assert.equal(empty.reason, "no-changes");
  assert.deepEqual(empty.suites, []);
});

test("unmapped paths return candidates and require an explicit selector", () => {
  const result = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: [
      "apps/web/src/components/MediaPlayer/Play.tsx",
      "apps/web/src/unknown/Thing.ts",
    ],
  });
  assert.equal(result.status, "needs-explicit");
  assert.equal(result.reason, "unmapped-path");
  assert.deepEqual(result.suites, []);
  assert.deepEqual(result.unknownPaths, ["apps/web/src/unknown/Thing.ts"]);
  assert.deepEqual(result.matchedAreas, ["web-player"]);
  assert.ok(
    result.candidates.some(
      (entry) =>
        entry.suite === "web" &&
        entry.selectors.includes("apps/web/e2e/player.spec.ts"),
    ),
  );
  assert.ok(
    result.candidates.some(
      (entry) =>
        entry.suite === "web" &&
        entry.selectors.includes("apps/web/e2e/smoke.spec.ts"),
    ),
  );
});

test("ambiguous areas return candidates instead of silently selecting a suite", () => {
  const result = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["packages/ui/src/Button.tsx"],
  });
  assert.equal(result.status, "needs-explicit");
  assert.equal(result.reason, "ambiguous-path");
  assert.deepEqual(result.suites, []);
  assert.deepEqual(result.ambiguousAreas, ["shared-ui"]);
  assert.deepEqual(result.candidates, [
    { suite: "web", platform: null, selectors: ["apps/web/e2e/smoke.spec.ts"] },
    {
      suite: "management-web",
      platform: null,
      selectors: ["apps/management-web/e2e/smoke.spec.ts"],
    },
    { suite: "mobile", platform: "android", selectors: ["hello-world"] },
    { suite: "mobile", platform: "ios", selectors: ["hello-world"] },
  ]);
});

test("auto selections over a cap require an explicit narrower selector", () => {
  const result = selectAuto({
    manifest: fixtureManifest(),
    changedFiles: ["apps/web/src/many/too-broad.ts"],
  });
  assert.equal(result.status, "needs-explicit");
  assert.equal(result.reason, "exceeds-caps");
  assert.deepEqual(result.suites, []);
  assert.deepEqual(result.capViolation.violations, ["webSpecs"]);
  assert.deepEqual(result.candidates, [
    {
      suite: "web",
      platform: null,
      selectors: [
        "apps/web/e2e/a.spec.ts",
        "apps/web/e2e/b.spec.ts",
        "apps/web/e2e/c.spec.ts",
      ],
    },
  ]);
});

test("explicit web, management-web, and mobile selectors validate against the manifest root", () => {
  const manifest = fixtureManifest();
  const root = makeFixtureRoot();
  try {
    const web = selectExplicit({
      manifest,
      tokens: ["web", "apps/web/e2e/player.spec.ts"],
      root,
    });
    assert.equal(web.status, "selected");
    assert.equal(web.command, "explicit");
    assert.deepEqual(web.suites, [
      {
        suite: "web",
        platform: null,
        selectors: ["apps/web/e2e/player.spec.ts"],
      },
    ]);

    const management = selectExplicit({
      manifest,
      tokens: ["management-web", "apps/management-web/e2e/admins.spec.ts"],
      root,
    });
    assert.equal(management.status, "selected");
    assert.equal(management.suites[0].suite, "management-web");

    const mobile = selectExplicit({
      manifest,
      tokens: ["mobile", "ios", "hello-world", "api-health"],
      root,
    });
    assert.equal(mobile.status, "selected");
    assert.deepEqual(mobile.suites, [
      {
        suite: "mobile",
        platform: "ios",
        selectors: ["api-health", "hello-world"],
      },
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("explicit selectors reject unsafe, unknown, opt-in, and over-cap selections", () => {
  const manifest = fixtureManifest();
  const root = makeFixtureRoot();
  try {
    const cases = [
      [[], "missing-selector"],
      [["full"], "unsupported-suite"],
      [["web"], "missing-selector"],
      [["web", "apps/web/e2e/../smoke.spec.ts"], "invalid-selector"],
      [["web", "apps/web/e2e/missing.spec.ts"], "invalid-selector"],
      [["web", "apps/management-web/e2e/smoke.spec.ts"], "invalid-selector"],
      [["management-web", "apps/web/e2e/smoke.spec.ts"], "invalid-selector"],
      [["mobile", "windows", "hello-world"], "invalid-platform"],
      [["mobile", "ios"], "missing-selector"],
      [["mobile", "ios", "Hello_World"], "invalid-selector"],
      [["mobile", "ios", "missing-flow"], "invalid-selector"],
      [["mobile", "ios", "tablet"], "invalid-selector"],
      [
        [
          "web",
          "apps/web/e2e/a.spec.ts",
          "apps/web/e2e/b.spec.ts",
          "apps/web/e2e/c.spec.ts",
        ],
        "exceeds-caps",
      ],
      [
        ["mobile", "ios", "hello-world", "api-health", "player-screen"],
        "exceeds-caps",
      ],
    ];
    for (const [tokens, reason] of cases) {
      const result = selectExplicit({ manifest, tokens, root });
      assert.equal(result.status, "rejected", `tokens: ${tokens.join(" ")}`);
      assert.equal(result.reason, reason, `tokens: ${tokens.join(" ")}`);
      assert.deepEqual(result.suites, []);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("CLI loads a manifest, emits JSON/text output, and exits non-zero for rejected explicit input", () => {
  const manifest = fixtureManifest();
  const root = makeFixtureRoot();
  const manifestPath = path.join(root, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  try {
    const auto = spawnSync(
      process.execPath,
      [
        SCRIPT_PATH,
        "--manifest",
        manifestPath,
        "auto",
        "--changed-file",
        "apps/web/src/components/MediaPlayer/Play.tsx",
        "--format",
        "text",
      ],
      { encoding: "utf8" },
    );
    assert.equal(auto.status, 0);
    assert.match(auto.stdout, /E2E auto: selected/);
    assert.match(auto.stdout, /web: apps\/web\/e2e\/player\.spec\.ts/);

    const invalid = spawnSync(
      process.execPath,
      [
        SCRIPT_PATH,
        "--manifest",
        manifestPath,
        "explicit",
        "web",
        "apps/web/e2e/missing.spec.ts",
        "--root",
        root,
      ],
      { encoding: "utf8" },
    );
    assert.equal(invalid.status, 1);
    const parsed = JSON.parse(invalid.stdout);
    assert.equal(parsed.status, "rejected");
    assert.equal(parsed.reason, "invalid-selector");

    const loaded = loadManifest(manifestPath);
    assert.equal(loaded.schemaVersion, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
