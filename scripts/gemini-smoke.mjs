#!/usr/bin/env node

import { readFile, stat } from "node:fs/promises";
import { extname, resolve } from "node:path";

const inputPath = process.argv[2];
const origin = process.env.GEMINI_SMOKE_ORIGIN || "http://127.0.0.1:3847";
const mimeTypes = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
]);

if (!inputPath) {
  throw new Error("Gebruik: bun run smoke:gemini -- /absoluut/pad/naar/testafbeelding.png");
}

const absolutePath = resolve(inputPath);
const mimeType = mimeTypes.get(extname(absolutePath).toLowerCase());
if (!mimeType) throw new Error("De smoketest accepteert alleen JPEG, PNG, WebP of AVIF.");

const inputStat = await stat(absolutePath);
if (inputStat.size > 8_000_000) throw new Error("De testafbeelding is groter dan 8 MB.");

const input = await readFile(absolutePath);
const response = await fetch(`${origin}/api/generate`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    carImage: `data:${mimeType};base64,${input.toString("base64")}`,
    imageSize: "512px",
    aspectRatio: "16:9",
    customPrompt: "Runtime-smoketest: behoud de voertuigen en maak een neutrale, lichte showroomachtergrond.",
  }),
});

const body = await response.json();
if (!response.ok || body.success !== true || typeof body.image !== "string") {
  throw new Error(`Gemini-smoketest mislukt (HTTP ${response.status}): ${body.error || "onbekende fout"}`);
}

const encodedImage = body.image.split(",", 2)[1] || "";
if (encodedImage.length < 1_000) throw new Error("Gemini gaf geen bruikbare afbeelding terug.");

console.log(`Gemini-smoketest geslaagd: HTTP ${response.status}, circa ${Math.round(encodedImage.length * 0.75)} outputbytes.`);
