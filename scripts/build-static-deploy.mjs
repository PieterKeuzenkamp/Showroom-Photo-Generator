#!/usr/bin/env node
import { cp, mkdir, rm, symlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const staging = resolve(tmpdir(), `smart-cardealer-static-${process.pid}`);
const output = resolve(root, "deploy/.output");
const template = resolve(root, "deploy/hostinger-static");
const ignoredNames = new Set([".git", ".next", "node_modules", "deploy"]);
const publicSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publicSupabaseKey = (
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)?.trim();

if (!publicSupabaseUrl || !publicSupabaseKey) {
  throw new Error(
    "Statische productiebuild gestopt: publieke Supabase URL/sleutel ontbreken. Start de build via de beveiligde Kan-configuratie.",
  );
}

const copySource = async (source, destination) => cp(source, destination, {
  recursive: true,
  filter: (path) => !ignoredNames.has(basename(path)),
});

try {
  await rm(staging, { recursive: true, force: true });
  await copySource(root, staging);
  await symlink(resolve(root, "node_modules"), resolve(staging, "node_modules"));

  await rm(resolve(staging, "app/api"), { recursive: true, force: true });

  const build = spawnSync("bun", ["run", "build"], {
    cwd: staging,
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXT_STATIC_EXPORT: "true",
      NEXT_PUBLIC_STATIC_PHP_API: "true",
      NEXT_PUBLIC_GENERATION_REQUIRES_AUTH: "true",
    },
    encoding: "utf8",
    stdio: "inherit",
  });
  if (build.status !== 0) throw new Error("Statische Next.js-build mislukt.");

  await rm(output, { recursive: true, force: true });
  await mkdir(dirname(output), { recursive: true });
  await cp(resolve(staging, "out"), output, { recursive: true });
  await cp(template, output, { recursive: true });

  console.log(`Statische Hostinger-release gereed: ${output}`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
