# Third-Party Notices

Baking Soda evaluates models on third-party benchmarks and builds on open datasets, typography, and design palettes. Third-party assets are **not** relicensed by this project; each remains under its original license. Benchmark evaluation datasets are downloaded at runtime and are not vendored into this repository unless noted.

## Benchmarks & Evaluation Suites

| Component | Source | License | Notes |
|---|---|---|---|
| MMLU-Pro | `TIGER-Lab/MMLU-Pro` | MIT | Referenced in directory and default scoring |
| GPQA (Diamond) | `idavidrein/gpqa` | CC BY 4.0 | Do not commit plain-text questions or answers online |
| HumanEval+ | `evalplus/evalplus` | Apache-2.0 | Built on OpenAI HumanEval (MIT) |
| SWE-bench | `SWE-bench/SWE-bench` | MIT | Referenced in directory and sample scores |
| RULER | `NVIDIA/RULER` | Apache-2.0 | Long-context reference benchmark |
| LiveCodeBench | `LiveCodeBench/LiveCodeBench` | MIT | Referenced in directory |
| Additional 55+ standards | See `data/benchmarks.json` | Various | Each entry lists its upstream URL and license |

## Taxonomy, Fonts, & Design

| Component | Source | License | Notes |
|---|---|---|---|
| O*NET-SOC taxonomy | U.S. Department of Labor / O*NET | CC BY 4.0 | Basis for occupation metadata in `data/occupations.json` |
| Paper Mono font | `paper-design/paper-mono` | SIL OFL 1.1 | Bundled under `apps/web/src/app/fonts/` (`OFL.txt`) |
| Flexoki color palette | Steph Ango (`kepano/flexoki`) | MIT | Light and dark ink/paper theme tokens |

Verify each license against the upstream source before adding or redistributing any dataset or asset.
