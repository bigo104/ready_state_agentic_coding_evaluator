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

export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length) throw new RangeError("Vector dimensions differ");
  let dot = 0,
    left = 0,
    right = 0;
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
