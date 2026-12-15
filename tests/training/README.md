# Synthetic Organize training data

The file `dataset.jsonl.gz` in the `organize-training-v0.8.0.zip` release archive contains **4,797 synthetic templates** across 11 graph families. Each template stores directed links and one feasible target drawing. Seven reproducible starts give 33,579 template/start pairs. That pair count includes the clean retention control. It does not count stripping captions as a new example or claim that a solver ran on every start.

The generator builds shapes and connections locally. No saved board, document, personal text, image, browser state or external service is needed. The dataset has no rows from the two reserved evaluation families. The included generator can produce them for fresh tests. None of these files is loaded by the extension.

## Read or regenerate the archive

Run these from the root of the unpacked training archive, where `dataset.jsonl.gz` sits beside `tests/`. They also work from the matching repository checkout if you copy the dataset to its root. The release build uses Node.js 22.24.0 on Linux x64, no npm packages. For byte-for-byte checks, pin the runtime as well as the source.

```sh
node --test tests/fixtures/organize-corpus.test.cjs tests/training/export-corpus.test.cjs
node --max-old-space-size=192 tests/training/export-corpus.cjs --verify=dataset.jsonl.gz --manifest=tests/training/manifest.json
```

To reproduce the dataset without overwriting the downloaded file:

```sh
node --max-old-space-size=192 tests/training/export-corpus.cjs --out=rebuilt.jsonl.gz
node --max-old-space-size=192 tests/training/export-corpus.cjs --verify=rebuilt.jsonl.gz --manifest=tests/training/manifest.json
```

The build streams one template at a time. It decodes each row and compares it with the generated original before measuring the target geometry. Verification checks both SHA-256 digests, the header, selection order, target geometry and counts. Neither command runs the planner. Wall time and memory appear only in the build log. The manifest has no timestamps or machine paths.

The [manifest](manifest.json) gives the archive size, compressed and decoded SHA-256, per-family selections, size bands, and separate counts for templates, nodes, links, captions and loops. Compression uses level 9 and a zero timestamp. Different runtime or compression builds may produce different gzip bytes. Omit `--manifest` to inspect a local rebuild's decoded digest and totals independently.

Extract one case as ordinary JSON. Pass its `input` to the planner. Keep its `target` for evaluation.

```sh
node tests/training/export-corpus.cjs --extract=dataset.jsonl.gz --id=spine/66/21 --scramble=scatter > example.json
node tests/training/export-corpus.cjs --extract=dataset.jsonl.gz --id=truss/1140/17 --scramble=branches --no-labels > large.json
```

The ID here is `family/size/seed`. A printed case ID also includes scale, caption rate and start. The default start is `clean`. See the complete [small tree](examples/canopy.json) and [loop and return links](examples/feedback.json) without decoding the dataset. To rebuild the manifest and examples in a new directory, add `--manifest=manifest.json --examples=examples` to the build command.

## Which rows were used where?

- **rank:** 320 unlabelled templates. Select `[scatter, permute, pile][seed % 3]` for the [candidate-ranking experiment](ranker.md). Candidate records and model results are separate from this graph archive.
- **comparison:** 120 templates, each compared from scatter, permute, pile and perturb starts. This makes 480 comparison cases.
- **core, walkthrough and smoke:** reproducible development and regression sets. The [benchmark guide](../fixtures/README.md) explains how to compare two implementations and interpret the measurements.
- **tiny, stress, varied and scale:** cover very small graphs through 1,536 nodes. The families include irregular trees, connected hubs, dense triangles, long paths with narrow cards and wide headings, splits and joins, reverse links, self-loops and several independent maps on one board.

A different seed can produce the same topology with different dimensions and positions. The manifest reports a conservative lower bound on distinct undirected structures. A clean target demonstrates one feasible layout. It does not prescribe the only correct answer or prove that the editor can render it.

## Replay the measured release runs

The [release ledger](validation.json) records the solver digest, exact options and safety counts for each batch, including rejected cases. It omits wall times. The 1,550 planner calls in this sweep are separate from generating 33,579 starts. A board with multiple starts contributes one call for each start. The same structure can appear in several batches.

| Nodes in a graph | Generated templates | Available starts | Planner calls in the ledger |
| --- | ---: | ---: | ---: |
| 2–8 | 632 | 4,424 | 104 |
| 9–89 | 1,312 | 9,184 | 448 |
| 90–160 | 2,221 | 15,547 | 726 |
| 161–600 | 588 | 4,116 | 176 |
| 601–1,099 | 11 | 77 | 22 |
| 1,100–1,536 | 33 | 231 | 74 |
| **Total** | **4,797** | **33,579** | **1,550** |

The generator manifest gives the number of templates and available starts. The last column counts calls by graph size across the ten ledger batches. These batches use different seeds, starts and caption settings. In the largest tier, the planner runs 30 times at 1,140 nodes and 22 times each at 1,280 and 1,536. The challenge, transfer and tributary tests below are separate.

```sh
# Short run, on already arranged maps
node tests/training/replay.cjs --only=retention --check > retention.json
# All ten batches. Allow time for large graphs. No other version is required.
node tests/training/replay.cjs --check > replay.json
# Optional paired comparison. Set BASELINE to organize-layout.js from v0.7.0.
node tests/training/replay.cjs --check --baseline="$BASELINE" > paired.json
```

The replay command accepts an older planner only if its hash matches the released v0.7.0 file. Without it, the tool checks only the current planner. To find a regression, run [the benchmark](../fixtures/README.md) with the batch’s options and `--json` for each individual result. A geometric pass means the returned positions and routes passed the stated checks. It says nothing about every possible layout or about physical keyboard shortcuts.

Across the ten batches, all 1,550 runs passed the geometry checks. These runs contain 330,900 link instances, including repeated links from different starts. In the retention batch, 142 of 160 already organized inputs kept every node position. This counts positions only. An arrow can change its route even when both endpoints stay on the same boxes.

### How the two versions compare

The two unlabelled batches below use the same inputs for each version. Both planners returned safe geometry on every start. Crossings count intersections between links that have no common endpoint. Length is the mean of the per-board averages in canvas units.

| Batch | Starts | Crossings, v0.7 → v0.8 | Bends, v0.7 → v0.8 | Mean length, v0.7 → v0.8 |
| --- | ---: | ---: | ---: | ---: |
| Comparison | 480 | 4,960 → 305 | 10,886 → 10 | 152.4 → 146.1 |
| Reserved families | 126 | 2,172 → 191 | 4,660 → 16 | 149.4 → 167.0 |

Crossings decreased on 436 of the 606 starts and stayed the same on the others. This came at a cost. Average link length **increased on 402 starts**, including 88 of the 126 reserved cases. In the comparison batch, the 166 reductions in length outweighed the 314 increases. In the reserved batch, average links were 17.5 units longer. To judge a layout, look at the branch spacing and trace a few long links as well as counting crossings.

### Independent challenge

The reserved families and the [additional challenge](challenge.cjs) are regression tests. The latter uses two families designed independently of the planner. After the first blind comparison, a wide but readable example exposed an unwanted tradeoff. The planner could shorten links by introducing unnecessary crossings. That observation led to a more conservative compaction candidate. The final results for these families are reruns, not an unseen test of the revised algorithm. Check the targets without running either planner, or rerun the challenge using the versions you want to compare.

```sh
node --test tests/training/challenge.test.cjs
node tests/training/challenge.cjs --target-only > target-check.json
node tests/training/challenge.cjs --engine=extension/organize-layout.js > challenge.json
# Check the compact report, optionally supplying the original v0.7.0 solver.
node tests/training/replay-challenge.cjs --check > challenge-summary.json
node tests/training/replay-challenge.cjs --baseline="$BASELINE" --check > challenge-comparison.json
```

The [challenge report](challenge-report.json) covers 20 distinct graphs. Each of 18 graphs has four starts, with and without captions. Two larger graphs have one scattered start each, also with and without captions. The 148 planner calls include four at 1,140 nodes. Only the 72 unlabelled smaller cases are comparable with v0.7.0. Safety checks include boxes, endpoints and caption clearance. Arrow crossings are scored separately and are not a safety failure.

## A second test of unfamiliar structures

The [transfer controls](transfer.cjs) contain 48 original drawings in three new families. An index opens into parallel comparisons. A winding spine carries long shortcuts in its margins. A gallery splits into strands, rejoins, then splits again. Each drawing has one plain and one captioned version. The pair shares a scrambled start and a checked example of a legible arrangement. These additional tests are separate from the 33,579 starts in the download.

The [first blind run](transfer-first.json) passed 91 of 96 safety checks. Three layouts were refused. Two more placed text over a box. Across the 18 already ordered starts, the planner introduced 353 crossings between unrelated links. That last defect would have been easy to miss by counting only safe results.

The [new results](transfer-report.json) are a regression check on those same examples, not another blind test. The fixture hash must still match. Compare both reports for costs such as turning a short but tangled link into a long straight one. Only 42 starts are small, unlabelled boards the v0.7.0 engine understood.

```sh
# Generate each original target, neutral label and scramble. No solver is needed.
node --test tests/training/transfer.test.cjs
node tests/training/transfer.cjs --fixtures > transfer.ndjson
node tests/training/replay-transfer.cjs --check > transfer-latest.json
node tests/training/replay-transfer.cjs --baseline="$BASELINE" --check > transfer-comparison.json
```

All 96 transfer runs passed the safety checks. Of the 18 already arranged starts, 12 kept zero unrelated crossings. The other six account for 47 new crossings, down from 353 on the first pass. A 68-node index illustrates the trade. Its captioned links averaged 761.7 canvas units before Organize and 186.9 afterward, with one new crossing. The winding spine cases account for 45 of the 47 crossings. On a board that already reads well, compare the result with the original and undo if a shortcut becomes harder to follow. The remaining 78 trials start from scrambled boards.

## Tributaries, an independent check on linked branches

A separate reviewer designed [eleven more graphs](tributaries.cjs) without seeing the planner or its earlier scores. The reviewer pinned the generator and every input and feasible reference before seeing the solver. Each graph has a plain and a captioned version. That's 22 trials, not 22 different topologies. The two versions of one selection have fixed obstacles. The largest board has 1,140 shapes and 1,524 connections, 508 of them captioned in the second version.

The [first result](tributaries-first.json) passed all 22 geometry checks, with no refusals. Thirteen trials had no crossings between unrelated arrows. The large plain trial had 297 such crossings, one close trace and about 417 units of shared line. Adding labels kept them clear of other elements but left 270 crossings. On that version the average connection was 283 scene units long against 122 on the reference drawing. A safe layout can still be hard to read. The reference demonstrates one feasible solution, not the only good one.

The first result led to a different way to arrange sparse, interconnected branches. The planner tries a second projection using distances through the whole network. It checks the routed arrows before accepting that alternative. For example, a candidate with a new shared run or more bends can't win this comparison.

The [replay](tributaries-report.json) reuses those same 22 trials. It is **not another blind test**. Nine layouts changed. All 22 still passed the geometry checks. Crossings between unrelated arrows fell from 782 to four. The 1,140-shape plain run had one crossing and no shared segments. The captioned version had no crossings and averaged 140 units per arrow. The reports record elapsed time, but the machine load varied between runs. Use the commands below to measure performance on the same machine under comparable conditions.

```sh
# Check the case fingerprint without running the solver.
node tests/training/tributaries.cjs --target-only
# Test the solver in this checkout or training archive.
engine=extension/organize-layout.js
hash=$(node -e 'const c=require("node:crypto"),f=require("node:fs");console.log(c.createHash("sha256").update(f.readFileSync(process.argv[1])).digest("hex"))' "$engine")
node tests/training/tributaries.cjs --engine="$engine" --sha256="$hash" --json > tributaries-local.json
```

Compare the input digest, engine SHA-256, row IDs, geometry counts and failures. Timings are specific to each machine and exclude browser layout, native text measurement, verification and saving.

## Where the data came from

These are original, procedurally generated examples distributed with this project. Some broad visual choices, such as contrasting pen widths and text sizes, were informed by hand-drawn examples. The generators do not need the originals. No user diagrams, exact source coordinates, text, bitmap assets or identifying metadata are in the bundle. There are no third-party model weights or imported graph datasets. This guide does not grant a separate data license.

## JSON Lines schema, version 1

Gunzip the asset as UTF-8. Each line ends with one LF. The first line is a header with the format name, start names, ordered shape types, units, coordinate convention and route rule. Subsequent lines each encode one template:

- `group`, `family`, `size`, `seed`, `scale` and `labels` identify the selection and generator settings. `labels` is false, true (request roughly one quarter), or a requested fraction. Use the edges themselves to count actual captions.
- `nodes`: rows of `[nodeNumber, x, y, width, height, fontSize, shapeIndex, strokeWidth]`. Coordinates are the top left of the target box in scene units. Shape indices follow the header. The short ID is "n" followed by the number in base 36.
- `edges`: rows of `[edgeNumber, sourceNumber, targetNumber, strokeWidth]`. Captioned links append `[labelWidth, labelHeight, startGap, endGap, caption]`. Edge IDs use the same base-36 rule with prefix "e".
- `positions` and `routes`: permutations of node and edge numbers preserving target list order. Input order is the order in `nodes` and `edges`.
- `override`: rows of `[edgeNumber, [x0,y0], [x1,y1], ...]` for nonstandard routes, including loops and parallel tracks. Other routes use the straight line through both centres, clipped to each shape's outline. Coordinates are not quantized.
- Starts share geometry, IDs, direction, pen widths and captions. The [replay code](export-corpus.cjs) restores the boxes and routes first. The [generator](../fixtures/organize-corpus.cjs) then applies a deterministic position transform keyed by family, size, seed and start. Use the bundled code for exact replay rather than substituting another random-number generator.
