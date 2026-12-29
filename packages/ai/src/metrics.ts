export interface RequestMetrics {
  model: string;
  responseModel?: string;
  status?: number;
  usage?: unknown;
}

export async function measure<T>(
  operation: string,
  metrics: RequestMetrics,
  run: () => Promise<T>,
) {
  const start = performance.now();
  const report = () => ({
    operation,
    ...metrics,
    durationMs: Math.round(performance.now() - start),
  });

  try {
    const value = await run();
    console.log(JSON.stringify({ ...report(), success: true }));
    return value;
  } catch (error) {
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
