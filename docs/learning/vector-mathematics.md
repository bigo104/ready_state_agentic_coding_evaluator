# Why doubling a vector leaves its rank unchanged

In [similarity.ts](../../packages/ai/src/similarity.ts), `cosine(a, b)` compares a document with a query. Predict the winner before doing the arithmetic. A is identical to the query. B is twice as long. C uses the same numbers as A in reverse order.

```ts
const documentA = [1, 2, 3];
const documentB = [2, 4, 6];
const documentC = [3, 2, 1];
const query = [1, 2, 3];
```

These are hand-picked teaching values. The demo obtains its own vectors from OpenAI. The offline ranking test uses a third set of values to make the three possible directions easy to see.

## Read one loop iteration

At index `i`, take `x = a[i]` and `y = b[i]`. Starting from zero, accumulate three numbers.

- `dot` adds `x × y`. Products reinforce one another when signs match. Opposing signs can cancel earlier contributions.
- `left` adds `x²`. This is the squared distance of the document from the origin across the axes visited so far.
- `right` adds `y²` for the query. It resets with every call to `cosine`, even though the query is unchanged.

The tables show the old total, the contribution and the new total **after** each row. Read across a row as three successive assignments. Parentheses in the product column make the multiplication order explicit.

### A against the query

| i   | x   | y   | dot              | left                | right               |
| --- | --- | --- | ---------------- | ------------------- | ------------------- |
| 0   | 1   | 1   | 0 + (1 × 1) = 1  | 0 + 1² = 0 + 1 = 1  | 0 + 1² = 0 + 1 = 1  |
| 1   | 2   | 2   | 1 + (2 × 2) = 5  | 1 + 2² = 1 + 4 = 5  | 1 + 2² = 1 + 4 = 5  |
| 2   | 3   | 3   | 5 + (3 × 3) = 14 | 5 + 3² = 5 + 9 = 14 | 5 + 3² = 5 + 9 = 14 |

### B against the query

| i   | x   | y   | dot               | left                   | right               |
| --- | --- | --- | ----------------- | ---------------------- | ------------------- |
| 0   | 2   | 1   | 0 + (2 × 1) = 2   | 0 + 2² = 0 + 4 = 4     | 0 + 1² = 0 + 1 = 1  |
| 1   | 4   | 2   | 2 + (4 × 2) = 10  | 4 + 4² = 4 + 16 = 20   | 1 + 2² = 1 + 4 = 5  |
| 2   | 6   | 3   | 10 + (6 × 3) = 28 | 20 + 6² = 20 + 36 = 56 | 5 + 3² = 5 + 9 = 14 |

### C against the query

| i   | x   | y   | dot              | left                  | right               |
| --- | --- | --- | ---------------- | --------------------- | ------------------- |
| 0   | 3   | 1   | 0 + (3 × 1) = 3  | 0 + 3² = 0 + 9 = 9    | 0 + 1² = 0 + 1 = 1  |
| 1   | 2   | 2   | 3 + (2 × 2) = 7  | 9 + 2² = 9 + 4 = 13   | 1 + 2² = 1 + 4 = 5  |
| 2   | 1   | 3   | 7 + (1 × 3) = 10 | 13 + 1² = 13 + 1 = 14 | 5 + 3² = 5 + 9 = 14 |

## From squared length to direction

Pythagoras gives squared distance as the sum of squared perpendicular components. Squaring makes a step of −3 contribute as much distance as a step of +3. Taking the square root restores the original units. The loop delays both square roots until all coordinates have contributed.

The dot product equals the document length times the query length times the cosine of their angle. Dividing by **both** lengths is equivalent to scaling each vector to unit length before taking the dot product.

```ts
const score = dot / (Math.sqrt(left) * Math.sqrt(right));
```

| Rank    | Document | Dot product | Document length     | Query length | Denominator     | Cosine                   |
| ------- | -------- | ----------: | ------------------- | ------------ | --------------- | ------------------------ |
| 1 (tie) | A        |          14 | √14 ≈ 3.7417        | √14          | √14 × √14 = 14  | 14 / 14 = 1              |
| 1 (tie) | B        |          28 | √56 = 2√14 ≈ 7.4833 | √14          | 2√14 × √14 = 28 | 28 / 28 = 1              |
| 3       | C        |          10 | √14 ≈ 3.7417        | √14          | √14 × √14 = 14  | 10 / 14 = 5/7 ≈ 0.714286 |

B doubles every coordinate of A. Its dot product doubles, its squared length quadruples and its length doubles. The two factors of two cancel. C has A's length but points in a different direction. Sorting by descending cosine puts A and B together ahead of C. JavaScript's stable sort keeps A before B for an exact tie given that input order.

## Check the boundary cases

Use the same query. These examples also show why negative components matter.

| Document     | Dot product                  | Length product | Score     | Geometry        |
| ------------ | ---------------------------- | -------------- | --------- | --------------- |
| [2, −1, 0]   | 2 × 1 + (−1) × 2 + 0 × 3 = 0 | √5 × √14       | 0         | Orthogonal, 90° |
| [−1, −2, −3] | −1 − 4 − 9 = −14             | √14 × √14      | −1        | Opposite, 180°  |
| [0, 0, 0]    | 0 + 0 + 0 = 0                | 0 × √14        | Undefined | No direction    |

A zero denominator here gives `NaN`, which fails `Number.isFinite` and triggers a `RangeError`. Different array lengths fail before the loop. Equal **coordinate counts** and individually nonzero **magnitudes** are required. Equal magnitudes are optional.

In exact arithmetic the interval is [−1, 1]. JavaScript rounds intermediates, including square roots. Try `2 / (Math.sqrt(2) * Math.sqrt(2))` in Watch. Close scores can differ in their last digits. Use a tolerance when checking approximate results. The implementation sorts raw values without clamping or rounding. A cosine of 0.714 is an angular comparison, not a probability of relevance.

## From 3 to 1,536

With the default embedding settings, each input text contributes one row of 1,536 numbers. The same loop runs 1,536 times per document, or 4,608 coordinate pairs for three documents. The first five numbers shown by `preview` are for inspection only. Ranking uses every coordinate.

A coordinate is a position along a learned axis. A concept can affect many coordinates and one coordinate can participate in many concepts. Labeling coordinate 0 “deployment” would be misleading. Even rotating all vectors together preserves angles while changing individual values. This also explains why equal array lengths alone are insufficient. A query and its documents need the same coordinate system. Here they use the same embedding model and dimensions.

Next, [watch the loop with the offline fixtures](debugging-ai-operations.md).
