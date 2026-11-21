import raw from "../../../../data/benchmarks.json";

export type BenchmarkStatus = "active" | "dynamic" | "saturated" | "historical" | "standard";

export type BenchmarkEra = {
  id: string;
  years: string;
  title: string;
  summary: string;
  milestones: string[];
};

export type EvalHarness = {
  id: string;
  name: string;
  maintainer: string;
  url: string;
  focus: string;
  license: string;
};

export type DirectoryBenchmark = {
  id: string;
  name: string;
  domain: string;
  year: number;
  creator: string;
  status: BenchmarkStatus;
  measures: string;
  metric: string;
  scale: string;
  license: string;
  limitation: string;
  harness?: string;
  url: string;
  aiRunnable?: boolean;
};

export type BenchmarkDirectoryData = {
  updated: string;
  eras: BenchmarkEra[];
  harnesses: EvalHarness[];
  benchmarks: DirectoryBenchmark[];
};

export const directory = raw as BenchmarkDirectoryData;

/** Ordered list of domains in the directory with entry counts. */
export function getDomains(benchmarks: DirectoryBenchmark[] = directory.benchmarks): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of benchmarks) {
    counts.set(b.domain, (counts.get(b.domain) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count }));
}
