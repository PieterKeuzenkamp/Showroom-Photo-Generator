import { homedir } from "node:os";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENV_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/;

export function toBwsUuidEnvironmentName(secretId) {
  if (!UUID_PATTERN.test(secretId)) throw new Error("Ongeldig BWS secret-id in het metadata-manifest.");
  return `_${secretId.replaceAll("-", "_")}`;
}

export function validateManifest(manifest) {
  if (manifest?.version !== 1 || !manifest.secrets || !manifest.profiles) {
    throw new Error("Ongeldig of niet-ondersteund BWS metadata-manifest.");
  }

  for (const [environmentName, secret] of Object.entries(manifest.secrets)) {
    if (!ENV_NAME_PATTERN.test(environmentName)) throw new Error(`Ongeldige env-naam: ${environmentName}`);
    toBwsUuidEnvironmentName(secret.id);
    if (!["public-client", "server-secret"].includes(secret.classification)) {
      throw new Error(`${environmentName} heeft een onbekende classificatie.`);
    }
    if (environmentName.startsWith("NEXT_PUBLIC_") && secret.classification !== "public-client") {
      throw new Error(`${environmentName} mag geen server-secret naar de browser publiceren.`);
    }
    if (!environmentName.startsWith("NEXT_PUBLIC_") && secret.classification === "public-client") {
      throw new Error(`${environmentName} moet expliciet als server-secret zijn geclassificeerd.`);
    }
  }

  for (const [profileName, profile] of Object.entries(manifest.profiles)) {
    if (!Array.isArray(profile.command) || profile.command.length === 0) {
      throw new Error(`BWS-profiel ${profileName} heeft geen vast commando.`);
    }
    if (!Array.isArray(profile.allow) || profile.allow.length === 0) {
      throw new Error(`BWS-profiel ${profileName} heeft geen allowlist.`);
    }
    for (const environmentName of profile.allow) {
      if (!manifest.secrets[environmentName]) throw new Error(`Onbekende variabele ${environmentName}.`);
    }
  }
  return manifest;
}

export function buildChildEnvironment(manifest, profileName, sourceEnvironment) {
  validateManifest(manifest);
  const profile = manifest.profiles[profileName];
  if (!profile) throw new Error(`Onbekend BWS-profiel: ${profileName}`);

  for (const forbidden of ["BWS_ACCESS_TOKEN", "BWS_CONFIG_FILE", "BWS_PROFILE"]) {
    if (sourceEnvironment[forbidden]) {
      throw new Error(`${forbidden} is onverwacht doorgegeven; proces wordt gestopt.`);
    }
  }

  const childEnvironment = {
    PATH: sourceEnvironment.PATH || `${homedir()}/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
    HOME: homedir(),
    PWD: process.cwd(),
    LANG: sourceEnvironment.LANG || "en_US.UTF-8",
    NODE_ENV: profileName === "build" ? "production" : "development",
  };

  for (const environmentName of profile.allow) {
    const injectedName = toBwsUuidEnvironmentName(manifest.secrets[environmentName].id);
    const value = sourceEnvironment[injectedName];
    if (!value) throw new Error(`BWS leverde geen waarde voor ${environmentName}.`);
    childEnvironment[environmentName] = value;
  }
  return childEnvironment;
}

export function getProfileCommand(manifest, profileName) {
  validateManifest(manifest);
  const profile = manifest.profiles[profileName];
  if (!profile) throw new Error(`Onbekend BWS-profiel: ${profileName}`);
  return [...profile.command];
}
