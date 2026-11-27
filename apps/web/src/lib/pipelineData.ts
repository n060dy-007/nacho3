import raw from "../../../../data/pipeline_sample.json";
import { normalizePipelineRecord, type PipelineRecord } from "./pipeline";

export type PipelineSampleData = {
  sample: boolean;
  updated: string;
  suiteName: string;
  records: PipelineRecord[];
};

const rawRecords = Array.isArray(raw.records) ? raw.records : [];
const records: PipelineRecord[] = [];
for (let i = 0; i < rawRecords.length; i++) {
  const rec = normalizePipelineRecord(rawRecords[i], i);
  if (rec) records.push(rec);
}

export const pipelineSample: PipelineSampleData = {
  sample: Boolean(raw.sample),
  updated: typeof raw.updated === "string" ? raw.updated : "",
  suiteName: typeof raw.suiteName === "string" ? raw.suiteName : "pipeline-sample",
  records,
};
