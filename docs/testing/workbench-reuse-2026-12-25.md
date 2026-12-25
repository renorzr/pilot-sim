# Workbench local build replay, 2026-12-25 UTC

Each run used a separate checkout on the same host, Node 24.19.0 and the
local build entry point with its own artifact directory. The original
checkout used 32ffb781. The final pair used the code in 4ddbba5d.
No live publication was performed. Each build started without a workspace
cache. The first two runs used the same existing project artifact. The
final two consumed the previous run's output in sequence.

| Seconds | Original | Intermediate synchronous seed | Final first run | Final new checkout |
| --- | ---: | ---: | ---: | ---: |
| npm ci | 5.4 | 10.2 | 10.4 | 10.2 |
| test:sites | 205.6 | 238.9 | 140.2 | 114.8 |
| Freeze | 46.3 | 56.0 | 52.9 | 49.6 |
| Total before publication | 257.2 | 305.0 | 203.5 | 174.6 |
| Asset preparation within sites | 58.1 | 69.1 | 15.5 | 56.7 |
| Asset verification within sites | 9.3 | 32.5 | 9.8 | 14.3 |
| Regional traffic within sites | 30.8 | 22.5 | 22.6 | 0.036 |
| Vite within sites | 40.1 | 44.2 | 31.0 | 8.3 |

Totals use unrounded parent durations. Host load and filesystem cache
varied significantly. Single runs cannot establish a typical speedup.
The final new checkout reused 14 checks, restored the Vite output, copied
22,790 unique locked objects from the preceding frozen artifact and
downloaded none. HTTP checks covered 24,717 pack files. All four frozen
inventories contained 25,720 files and compared byte for byte equal.

Inventory SHA-256 was
`952210b8ab0df45c219ec507939249924fdccf8af6af763fec952bb134f9afaf`.
