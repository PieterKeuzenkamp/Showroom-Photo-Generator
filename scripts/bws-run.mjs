#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { homedir } from "node:os";
import { validateManifest } from "./lib/bws-runtime.mjs";

const repositoryRoot = resolve(import.meta.dirname, "..");
const manifestPath = resolve(repositoryRoot, "config/bws-kan-automotive.json");

const loadManifest = async () => validateManifest(JSON.parse(await readFile(manifestPath, "utf8")));
const commandVersion = (command, args) => {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
};

async function doctor() {
  const manifest = await loadManifest();
  const classifications = Object.values(manifest.secrets).reduce((counts, secret) => {
    counts[secret.classification] = (counts[secret.classification] || 0) + 1;
    return counts;
  }, {});
  console.log(`BWS CLI: ${commandVersion("bws", ["--version"]) || "niet gevonden"}`);
  console.log(`BWS manifest: geldig (${classifications["public-client"] || 0} public-client, ${classifications["server-secret"] || 0} server-secret)`);
  console.log(`BWS sessietoken: ${process.env.BWS_ACCESS_TOKEN ? "aanwezig" : "niet ingesteld"}`);
}

function loadBwsValues(manifest) {
  const injectedEnvironment = {};
  for (const secret of Object.values(manifest.secrets)) {
    const result = spawnSync("bws", ["secret", "get", secret.id, "--output", "json"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
        HOME: homedir(),
        BWS_ACCESS_TOKEN: process.env.BWS_ACCESS_TOKEN,
      },
    });
    if (result.status !== 0) {
      throw new Error(`BWS kon een allowlisted secret niet ophalen (id ${secret.id}).`);
    }
    const value = JSON.parse(result.stdout).value;
    if (!value) throw new Error(`BWS leverde een lege waarde voor secret-id ${secret.id}.`);
    injectedEnvironment[`_${secret.id.replaceAll("-", "_")}`] = value;
  }
  return injectedEnvironment;
}

async function runProfile(profileName) {
  const manifest = await loadManifest();
  if (!manifest.profiles[profileName]) throw new Error(`Onbekend profiel: ${profileName}`);
  if (!process.env.BWS_ACCESS_TOKEN) throw new Error("BWS_ACCESS_TOKEN ontbreekt in de host-shell.");
  const injectedEnvironment = loadBwsValues(manifest);
  const child = spawn("node", ["scripts/bws-child-runner.mjs", profileName], {
    cwd: repositoryRoot,
    env: {
      PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
      HOME: homedir(),
      ...injectedEnvironment,
    },
    stdio: "inherit",
  });
  child.on("error", (error) => {
    console.error(`Kon BWS niet starten: ${error.message}`);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    process.exitCode = signal ? 1 : (code ?? 1);
  });
}

const action = process.argv[2] || "doctor";
(action === "doctor" ? doctor() : runProfile(action)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
