import assert from "node:assert/strict";
import test from "node:test";
import manifest from "../config/bws-kan-automotive.json" with { type: "json" };
import { buildChildEnvironment, toBwsUuidEnvironmentName, validateManifest } from "./lib/bws-runtime.mjs";

test("manifest bevat alleen expliciet geclassificeerde waarden", () => {
  assert.equal(validateManifest(manifest), manifest);
  assert.equal(manifest.secrets.GEMINI_API_KEY.classification, "server-secret");
});

test("childomgeving bevat alleen allowlisted configuratie", () => {
  const source = { PATH: "/usr/bin", LANG: "nl_NL.UTF-8" };
  for (const secret of Object.values(manifest.secrets)) {
    source[toBwsUuidEnvironmentName(secret.id)] = `test-${secret.id}`;
  }
  const child = buildChildEnvironment(manifest, "build", source);
  assert.equal(child.NEXT_PUBLIC_SUPABASE_URL.startsWith("test-"), true);
  assert.equal(child.NEXT_PUBLIC_SUPABASE_ANON_KEY.startsWith("test-"), true);
  assert.equal(child.GEMINI_API_KEY.startsWith("test-"), true);
  assert.equal("BWS_ACCESS_TOKEN" in child, false);
});

test("server-secrets mogen nooit een NEXT_PUBLIC naam krijgen", () => {
  const unsafe = structuredClone(manifest);
  unsafe.secrets.NEXT_PUBLIC_GEMINI_API_KEY = {
    id: "575bd824-8cb7-4527-b49c-b483011fedd5",
    classification: "server-secret",
  };
  assert.throws(() => validateManifest(unsafe), /mag geen server-secret/);
});

test("gelekt BWS-token stopt het childproces", () => {
  assert.throws(
    () => buildChildEnvironment(manifest, "dev", { BWS_ACCESS_TOKEN: "niet-toegestaan" }),
    /onverwacht doorgegeven/
  );
});
