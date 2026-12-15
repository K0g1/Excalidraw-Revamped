# Should a small model pick the final layout?

**Not by default.** A close match to the target drawing can still make a map harder to follow. We tested two small rankers on the same legal layouts as the geometric scorer. Neither consistently reduced crossings and turns while keeping the drawing compact. The extension uses structural scoring. It does not load model weights or read board text for this experiment.

## Replay

Run from a source checkout or the root of the extracted training ZIP with Node 22 on Linux x64. The archive already includes `rank-candidates.jsonl.gz`, so you can skip the first command when reproducing just the model fit.

```sh
node tests/training/rank-candidates.cjs rank-candidates.jsonl.gz
node tests/training/rank-model.cjs rank-candidates.jsonl.gz > comparison.json
cmp tests/training/ranker-report.json comparison.json
node --test tests/training/rank-model.test.cjs
```

Append `--parallel` to the first command to replay seeds 21–28 and 29–36 in two workers, as the release builder does. Both modes join the observations in seed order and give the same decoded SHA-256.

The first command instruments a copy of the solver in memory, runs synthetic boards and records the structurally shortlisted layouts that the planner could actually route. It rejects candidates that fail an independent geometry check. Scores use the features in [rank-candidates.cjs](rank-candidates.cjs). A graph contributes only if at least two meaningfully different finalists remain and the geometric scorer’s first choice is still present. The second command fits and evaluates both models. The [report](ranker-report.json) includes the SHA-256 of the decoded observations, all fitted coefficients and separate results for each split.

The first candidate is the planner’s actual choice at the end of the comparison, including any viewport adjustment. A lower base score alone does not override it. The observations store family, seed, case ID, and an array of candidate metrics, structural features, base score, and distance from that synthetic target. The [data manifest](manifest.json) lets you regenerate the input and target. No model sees element IDs, topics, hidden target positions or geometry-error labels as input features. These are geometric ranking trials, not language-model fine-tuning.

## What was measured

For each of five development families, use 29, 66, 105 and 122 nodes, seeds 21–36, and a scatter, permutation or pile start chosen by the seed. The first 12 seeds on four families make up the training split. The remaining seeds on those families test new drawings. The fifth family, archipelago, tests generalization to a family excluded from model fitting. The planner itself has seen this family during development. The separate, reserved release benchmark is never used to fit these models.

1. **Imitation** minimizes a combination of relative pairwise distance error (34%), linked-neighbor distance error (33%) and lost five-nearest-neighbor recall (33%). Translation, rotation and mirroring have no direct penalty.
2. **Visual cost** adds a penalty of `(8 × crossings + 2.5 × bends + 0.05 × shared track length) / links`. These priorities are design choices, not learned human ratings.
3. **Oracle** selects the candidate closest to the hidden target. This is an upper bound for geometric imitation within this shortlist. It cannot run on arbitrary user boards.

Both models use pairwise logistic regression over differences of standardized features. Each graph contributes equal total weight. Standard deviations are fitted only on training examples. The fixed training schedule uses 260 full-batch updates, L2 regularization of 0.015 and a curvature-based step size. Lower predicted cost wins. The model loader and candidate probe are tests only.

## Results on the evaluation split

The two models each saw 192 training graphs. The comparison below uses the other 128 graphs, covering 11,440 arrows and 2,957 candidate layouts in total. Lower is better in every column. A crossing counts two unrelated arrows intersecting. The viewport cost estimates how far a reader needs to zoom out.

| Selection method | Crossings | Bends | Geometry error | Viewport cost |
| --- | ---: | ---: | ---: | ---: |
| Shipped rules | 132 | 0 | 0.3387 | 2.3694 |
| Imitation model | 178 | 3 | 0.3368 | 2.4594 |
| Visual-cost model | 132 | 0 | 0.3397 | 2.4256 |
| Oracle, target known | 319 | 75 | 0.3202 | 2.4354 |

The imitation model slightly reduced average geometry error but introduced 46 extra crossings. The visual-cost model matched the number of crossings and bends at the expense of a larger viewport. Even the target-aware oracle made the paths harder to follow. This is why the default uses geometry and graph structure instead of learned weights.

## Limits

The generator gives one feasible target for each graph, even though several layouts may read equally well. More target imitation can therefore conflict with the goal of minimizing crossings. The viewport score is the size of a 1.45:1 view needed to display the drawing, normalized by median shape scale and the square root of node count. Lower is more compact. It is a proxy for legibility, not a usability score.

These experiments compare routed finalists, not the entire editor workflow. They do not test text meaning, labels, pinned selections or very large maps. See [the separate semantic experiment](semantic/README.md), [the graph benchmark](../fixtures/README.md) and the release verification notes for those checks.
