import rawManifest from "../../public/monitor-manifest.json";

export interface DatasetFileEntry {
  sha256: string;
  bytes: number;
}

export interface MonitorManifest {
  schemaVersion: number;
  updated: string;
  sample: boolean;
  counts: {
    benchmarks: number;
    occupations: number;
    models: number;
    leaderboardBenchmarks: number;
    samplePipelineRuns: number;
    graders: number;
  };
  graders: string[];
  datasetSha256: string;
  files: Record<string, DatasetFileEntry>;
}

export const monitorManifest: MonitorManifest = rawManifest;
