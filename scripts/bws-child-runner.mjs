#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { buildChildEnvironment, getProfileCommand, validateManifest } from "./lib/bws-runtime.mjs";

const repositoryRoot = resolve(import.meta.dirname, "..");
const manifest = validateManifest(
  JSON.parse(await readFile(resolve(repositoryRoot, "config/bws-kan-automotive.json"), "utf8"))
);
const profileName = process.argv[2];
const [command, ...args] = getProfileCommand(manifest, profileName);
const child = spawn(command, args, {
  cwd: repositoryRoot,
  env: buildChildEnvironment(manifest, profileName, process.env),
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(`Kon profiel niet starten: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
