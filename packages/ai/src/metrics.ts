export interface RequestMetrics {
  model: string;
  responseModel?: string;
  status?: number;
  usage?: unknown;
  requests?: number;
  usageByRequest?: unknown[];
}

/**
 * T is the resolved result of one operation (text, an assessment, or number[][]).
 * Passing a function lets us start the clock before the work begins. Passing
 * an already-started promise could miss the start of the request.
 */
export async function measure<T>(
  operation: string,
  metrics: RequestMetrics,
  run: () => Promise<T>,
) {
  // 1. The factory has already built the client. Start a monotonic clock here.
  const start = performance.now();
  // 2. Define a closure now, take the snapshot later. Both this closure and
  // the client's fetch function hold references to the same metrics object.
  // Spread copies its current fields when report() runs (a shallow copy).
  // Subtracting timestamps includes waiting, parsing and local validation.
  const report = () => ({
    operation,
    ...metrics,
    durationMs: Math.round(performance.now() - start),
  });

  try {
    // 3. Invoke the callback once. It runs up to its first suspension, then
    // await resumes here after fulfillment. Meanwhile fetch records status
    // and, when available, the provider's usage and response model.
    const value = await run();
    // 4. Emit rounded milliseconds and metadata separately. The caller gets
    // the original resolved value, including the same array/object identity.
    console.log(JSON.stringify({ ...report(), success: true }));
    return value;
  } catch (error) {
    // 4 (failure). A throw or rejection skips the success path. A network
    // failure can leave status unset. Local validation can fail after HTTP 200.
    // Log the category and available fields, then reject with a safe error.
    // SDK errors can include authorization details and request bodies.
    console.error(
      JSON.stringify({
        ...report(),
        success: false,
        category: error instanceof Error ? error.constructor.name : "Unknown",
      }),
    );
    throw new Error("OpenAI operation failed");
  }
}
