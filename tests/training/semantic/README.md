# Can the words in a note break a layout tie?

Only sometimes. In the new-topic set the guarded rule changed eight decisions. Six put the intended notes closer and two pushed them farther apart. Under stress it helped twice and hurt twice. **Keep text scoring out of Organize by default.**

This is a local test of word matching on [invented notes](maps.cjs). It uses no saved boards, network calls, model weights or training. The extension never loads these files.

## Replay

From the repository root with Node.js 22 or 24, no npm packages:

```sh
node tests/training/semantic/evaluate.cjs --check
node tests/training/semantic/evaluate.cjs --gaps
```

The first command checks the [saved counts](report.json) and geometry assertions. The second prints mean box-to-box distance per intended pair in scene units. Those distances depend on the checked-out planner. Run without flags to print the counts, or use `--save` to replace the report after reviewing a change.

## Results

Each cell counts trials in which the chosen arrangement gives the smaller sum of gaps for the two intended pairs. An abstention keeps the structural layout and still counts in the denominator.

| Synthetic set | Distinct scored branches | Structure and style | TF-IDF | Guarded |
| --- | ---: | ---: | ---: | ---: |
| Development | 14 | 14/28 | 16/28 | 18/28 |
| New topics, same challenges | 14 | 14/28 | 16/28 | 18/28 |
| Stress, different wording | 8 | 8/16 | 6/16 | 8/16 |

Each branch appears twice with the two detail IDs reversed. This makes the baseline 50% by design. The two trials are **not independent samples**. The new topics repeat the development patterns. The stress cases were written after the first run. These numbers cannot predict gains on real boards or tell us whether fine-tuning would help.

## How the test works

1. [The script](evaluate.cjs) runs the checkout’s `layoutMindmap` on two 11-node graphs with fixed box sizes. Each has two branches. In each branch two headings and two details share a parent. The text stays separate from the geometry input.
2. The test creates four tied alternatives per graph from the returned positions and paths. Only two interchangeable detail leaves per branch may trade places, with their matching arrow paths. These alternatives are test constructions, not finalists captured inside the solver. [Independent checks](../../fixtures/organize-measures.cjs) verify every layout, including bindings at box boundaries, overlap, crossings, bends and wire length. Separate assertions reject swaps across parents, locks, different strokes and explicit order constraints. This does not test native rendering.
3. **TF-IDF** builds one normalized word-frequency vector per leaf, weighting each word by `1 + log(5 / (1 + branch document frequency))`. It compares four heading-detail pairs per branch, eight per board. The larger total cosine similarity chooses the pairing. A tie keeps the baseline. **Guarded** breaks cosine ties with shared adjacent word pairs, requires each match to be both notes’ strict first choice, and abstains on “no”, “not”, “never” or “without”.
4. The selected layout minimizes total box-edge gaps for the predicted pairs. The authored pairings enter only when scoring the result. Repeated generic labels have no target and must stay put. Even an identical phrase in a different branch cannot compete.

Word order distinguishes “Editor asks writer” from “Writer asks editor”. Both text rules still matched “Dealer buys” to “Dealer sold lamp” instead of “Collector sold lamp”. And “Morning east” can belong with “Morning west” or “Evening east” depending on whether the reader groups by shift or district. The `hiddenIntent` control scores both intentions against identical inputs.

Before considering a learned scorer, compare it locally against these baselines on **fresh** topics with independently judged layout preferences. Include a “leave it alone” option, count harmful changes separately and measure latency on larger graphs. Never let a text score override explicit relationships or unsafe geometry.
