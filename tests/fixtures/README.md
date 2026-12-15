# Organize geometry benchmark

Run these commands from the repository root with Node.js. No packages, saved drawings or remote services are required.

```sh
node --test tests/fixtures/organize-corpus.test.cjs
node tests/benchmark-organize.cjs --help
node tests/benchmark-organize.cjs --target-only --sizes=24,64,120 --seeds=1..20 --scrambles=all --labels=.03
```

The last command checks 300 generated training graphs under seven starting conditions (2,100 pairs). It does **not** run Organize. Each graph comes with one clear drawing that shows what is possible. The measurements let Organize choose a different arrangement. No pixel matching or model training takes place.

The [synthetic archive guide](../training/README.md) covers the downloadable dataset, its manifest, exact replay and the separate candidate-ranking experiment. The dynamic families accept 2 through 1,536 nodes (minimum 6 on the reserved families). The showcase uses fixed sizes.

## Comparing versions

Set `BASELINE` to a trusted copy of the previous version's layout module. The candidate defaults to the current checkout. Use `--engine` to test another build. Compare the same seeds, sizes and starting conditions. Include clean inputs to catch unnecessary redraws.

```sh
node tests/benchmark-organize.cjs --baseline="$BASELINE" --sizes=36,120 --seeds=1..4 --scrambles=scatter,clean
node tests/benchmark-organize.cjs --families=archipelago --sizes=120 --labels=.03 --scrambles=branches,squash
node tests/benchmark-organize.cjs --split=showcase --scrambles=clean --labels=true
node tests/benchmark-organize.cjs --split=stress --sizes=48,160 --seeds=5,11
node tests/benchmark-organize.cjs --target-only --split=varied --sizes=2,36,228,570,1140,1536 --seeds=17 --scrambles=all --labels=.03
```

Keep the default unlabelled comparison when the baseline lacks arrow-label support. Test captions separately. A decimal label rate is a requested fraction, subject to available room. `true` requests about a quarter of the links. `both` repeats each case without and with captions. `--scale` changes coordinates, box dimensions and text size while keeping pen widths and binding gaps fixed.

**Holdout:** choose the implementation before testing the two reserved graph families. Use fresh seeds. Once a result has influenced tuning, do not describe it as blind validation.

```sh
node tests/benchmark-organize.cjs --split=holdout --baseline="$BASELINE" --sizes=36,120 --seeds=701..704
```

Use `--json` for machine-readable output or `--json=results.json` for full per-case records plus the terminal summary. Keep reports outside source control. Exit status 1 indicates a failed target or candidate, including unsafe geometry. Baseline failures are reported separately. Status 2 indicates a command or setup error. Wall timings exclude generation and evaluation. They depend on load and are not a release threshold.

## What varies

- **Train:** canopy branches, a heading spine, radial plumes, cross-linked neighborhoods and an archipelago of compact hubs. Aggregate spacing, typography and stroke ranges from hand-arranged maps informed the two writing styles. All positions, names and links are synthetic.
- **Stress:** switchyard has repeated splits and merges. Whorl concentrates many arms on one hub.
- **Varied:** truss has dense triangles. Feedback includes antiparallel arrows and self-loops, which require bends even in clear targets. Ribbon is a long path with very different box proportions. Islets packs independent connected maps for sizes of four and up.
- **Showcase:** observatory and transit are fixed, named drawings for visual checks. Changing a seed here does not create new topology.
- **Holdout:** corona links coequal headings in a cycle. Braid selects a spanning tree and extra links from a mesh.
- **Starts:** scatter positions independently, permute existing centres, pile into clusters, perturb a few nodes, squash the whole map, exchange connected branches or retain the clean drawing. All preserve sizes, IDs, directions and bindings.

The library exports `makeCase(options)`, the lazy `cases(options)` iterator and `evaluate(input, result)`. Send only the case's `input` to the planner. The independent `target` is for comparison. A case ID records family, size, seed, scale, label rate and starting condition.

## Reading a report

- **Coverage:** `graphs` counts family/size/seed combinations. `pairs` includes repeated starts and label modes. `topologyLowerBound` counts distinct undirected structures certified by four rounds of neighbour-colour refinement. Different IDs, arrow direction, text and positions do not increase that lower bound. Some different graphs can still share a signature.
- **Safety:** check refusals, invalid outputs and unsafe results before comparing quality. Dimensions, fixed positions, ports, body overlap, stroke envelopes and label collisions are checked from returned geometry. Straight segments and default unrounded caption centres cannot establish native curve, arrowhead or editor behaviour. Run installed-browser checks as well.
- **Totals and comparisons:** `safeCounts` sums successful safe results. `safeMeans` averages per graph/start and omits inapplicable values. `paired` compares only cases where both results were safe, reporting candidate minus baseline. A positive change in clearance has a different meaning from a positive change in crossings. There is no combined quality score.
- **Routes:** proper crossings between unrelated arrows, incident crossings, contacts and shared tracks are separate. `bends` counts direction changes. `bentRoutes` counts all multipoint arrows, including collinear ones. Straight lines within 8° of an axis count as vertical or horizontal.
- **Spacing:** gaps are Euclidean distances between bounding boxes in scene units. `gapMedian` uses linked pairs. `nearestMedian` uses each box's closest neighbour. `crampedPct` uses two local font sizes as a diagnostic threshold. Read these beside occupancy and aspect ratio to spot oversized layouts.
- **Priority and grouping:** `weightedMean` weights path length by the smaller endpoint font divided by median font (minimum weight 1), multiplied by the square root of relative stroke width. `headlineMean` requires both endpoints to reach 1.4 times median font. `heavyMean` uses above-median strokes. `cohesionPct` measures how many graph neighbours of a degree-k node appear among its k nearest boxes, with fractional credit for ties. `hubSpan` measures the occupied angle around the highest-degree hub.
