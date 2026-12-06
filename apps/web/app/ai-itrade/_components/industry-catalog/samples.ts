import dataset from "../../../../../../fixtures/ai-itrade/industry-samples-v2026-12/samples.json";
import type { Industry, Theme } from "./types";

export type IndustrySample = Readonly<{
  datasetVersion: string; industry: Industry; theme: Theme; documentCode: string; title: string; content: string;
}>;
export const SAMPLE_DATASET_VERSION = dataset.datasetVersion;
// The versioned fixture is the single content owner for UI and root HTTP acceptance.
export function industrySample(industry: Industry, theme: Theme): IndustrySample | undefined {
  return dataset.documents.find(document => document.industry === industry && document.theme === theme) as IndustrySample | undefined;
}
/** Fixed UTF-8 test data only; quote every cell using the original CSV grammar. */
export function sampleCsv(sample: IndustrySample): string {
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  return `documentCode,title,content\n${[sample.documentCode, sample.title, sample.content].map(cell).join(",")}\n`;
}
