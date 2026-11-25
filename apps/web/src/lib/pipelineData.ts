import raw from "../../../../data/pipeline_sample.json";
import type { PipelineRecord } from "./pipeline";

export type PipelineSampleData = {
  sample: boolean;
  updated: string;
  suiteName: string;
  records: PipelineRecord[];
};

export const pipelineSample = raw as unknown as PipelineSampleData;
