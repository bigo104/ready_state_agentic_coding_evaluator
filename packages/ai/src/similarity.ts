// An embedding represents text as a point in a learned coordinate system.
// Each dimension is one numeric coordinate. Meaning is generally distributed
// across coordinates, so an axis rarely has a simple human-readable label.
export const documents = [
  {
    id: "deploy",
    text: "Roll back a failed ECS deployment by restoring the previous task definition revision.",
  },
  {
    id: "database",
    text: "Add a composite MySQL index to speed up searches by project and creation date.",
  },
  {
    id: "ui",
    text: "Use RTK Query cache tags to refresh the React task list after a mutation.",
  },
];
export const query =
  "How do I recover the last healthy release after a bad container rollout?";

/**
 * Calculates the cosine similarity between two numeric vectors.
 *
 * The result is the dot product divided by the product of both vectors'
 * magnitudes. Values closer to `1` indicate similar direction, `0` indicates
 * orthogonality, and `-1` indicates opposite direction. Exactly 1 means the
 * same direction. Each vector needs nonzero magnitude. Their magnitudes
 * may differ. Equal dimensions let us pair coordinates, but only a shared
 * embedding space gives those pairs consistent meaning. Array lengths alone
 * cannot tell us whether two models use compatible axes.
 *
 * @see https://en.wikipedia.org/wiki/Cosine_similarity
 */
export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length) throw new RangeError("Vector dimensions differ");

  let dot = 0,
    left = 0,
    right = 0;

  // At index i, add one coordinate pair to the totals for indices 0..i-1.
  // dot tracks alignment: matching signs add, opposite signs subtract.
  // left and right track squared lengths independently. Squaring makes
  // negative coordinates contribute positive distance along each axis.
  for (const [i, x] of a.entries()) {
    const y = b[i]!;
    dot += x * y; // Add a[i] times b[i] to the running dot product.
    left += x * x; // Add a[i] squared to the document's sum of squares.
    right += y * y; // Add b[i] squared to the query's sum of squares.
  }
  // Pythagoras in N dimensions: each square root gives a vector's length.
  // The dot product scales with both lengths. Dividing by their product
  // removes both scale factors, leaving the cosine of the angle in [-1, 1]
  // in exact arithmetic. Rounding can move a result slightly past a bound.
  const score = dot / (Math.sqrt(left) * Math.sqrt(right));
  // A zero vector has no direction. Its zero denominator gives 0/0 (NaN).
  // Non-finite inputs or overflow can also produce a non-finite score.
  if (!Number.isFinite(score))
    throw new RangeError("Expected finite, nonzero vectors");
  return score;
}

// slice excludes its end index. Show at most five leading coordinates and
// always omit at least one for nonempty inputs, leaving the vector intact.
export function preview(v: number[]) {
  return {
    dimensions: v.length,
    sample: v.slice(0, Math.min(5, v.length - 1)),
  };
}

export function rank(vectors: number[][], target: number[]) {
  if (vectors.length !== documents.length)
    throw new RangeError("Document count mismatch");
  // Pair each row with its original ID before sorting. Compare full rows
  // against one query, then put the closest directions (highest scores) first.
  return documents
    .map(({ id }, i) => {
      const vector = vectors[i]!;
      return { id, ...preview(vector), score: cosine(vector, target) };
    })
    .sort((a, b) => b.score - a.score);
}
