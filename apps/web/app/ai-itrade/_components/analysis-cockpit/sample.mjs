// Test-only sample selection. Actual producer responses are never bundled into the product.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { snapshot } from "../business-overview-extension/test-fixtures.mjs";
export function producerSamples() {
  const path = process.env.B25_PRODUCER_SAMPLES || resolve(process.cwd(), ".artifacts/itrade-test/B25-producer-samples.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}
export const samples = producerSamples();
export const sample = () => structuredClone(samples?.overview ?? snapshot());
