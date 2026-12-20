/**
 * Regenerates the sample fixtures (8-page PDF + 44-question questionnaire).
 * Run: npm run fixtures
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateSampleFixtures } from "../src/core/sample-fixtures.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
console.log(await generateSampleFixtures(root));
