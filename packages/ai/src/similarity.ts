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
 * orthogonality, and `-1` indicates opposite direction. Both vectors must
 * have the same nonzero magnitude; otherwise this function throws a
 * `RangeError`.
 *
 * @see https://en.wikipedia.org/wiki/Cosine_similarity
 */
export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length) throw new RangeError("Vector dimensions differ");

  let dot = 0,
    left = 0,
    right = 0;

  // Accumulate the dot product and squared 
  // magnitudes for cosine similarity.
  for (const [i, x] of a.entries()) {
    const y = b[i]!;
    dot += x * y;
    left += x * x;
    right += y * y;
  }
  const score = dot / (Math.sqrt(left) * Math.sqrt(right));
  if (!Number.isFinite(score))
    throw new RangeError("Expected finite, nonzero vectors");
  return score;
}

export function preview(v: number[]) {
  return {
    dimensions: v.length,
    sample: v.slice(0, Math.min(5, v.length - 1)),
  };
}

export function rank(vectors: number[][], target: number[]) {
  if (vectors.length !== documents.length)
    throw new RangeError("Document count mismatch");
  return documents
    .map(({ id }, i) => {
      const vector = vectors[i]!;
      return { id, ...preview(vector), score: cosine(vector, target) };
    })
    .sort((a, b) => b.score - a.score);
}
