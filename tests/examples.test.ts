import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { chat, embeddings, mysql, readConfig } from "@readystate/config";
import { embedExample, generate } from "@readystate/ai";
import { cosine } from "../packages/ai/src/similarity.js";

const request = vi.mocked(fetch);
const usage = { input_tokens: 10, output_tokens: 12, total_tokens: 22 };
function completion(text: string) {
  return Response.json({
    id: "resp_test",
    object: "response",
    model: "gpt-5-mini",
    created_at: 1,
    status: "completed",
    usage,
    output: [
      {
        type: "message",
        role: "assistant",
        id: "msg_test",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
  });
}
function vectors(...values: number[][]) {
  return Response.json({
    object: "list",
    model: "text-embedding-3-small",
    usage: { prompt_tokens: 7, total_tokens: 7 },
    data: values.map((embedding, index) => ({
      index,
      embedding,
      object: "embedding",
    })),
  });
}
beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "mock-secret");
  vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "3");
  vi.stubEnv("OPENAI_CHAT_MODEL", undefined);
  vi.stubEnv("OPENAI_EMBEDDING_MODEL", undefined);
  vi.spyOn(console, "log").mockImplementation(() => { });
  vi.spyOn(console, "error").mockImplementation(() => { });
});
afterEach(() => {
  vi.restoreAllMocks();
  request.mockClear();
});
it("validates just the requested settings without revealing input", () => {
  expect(
    readConfig(chat, { OPENAI_API_KEY: "test", MYSQL_PORT: "invalid" })
      .OPENAI_CHAT_MODEL,
  ).toBe("gpt-5-mini");
  expect(() =>
    readConfig(embeddings, {
      OPENAI_API_KEY: "test",
      OPENAI_EMBEDDING_DIMENSIONS: "-1",
    }),
  ).toThrow(/DIMENSIONS/);
  expect(() => readConfig(mysql, {})).toThrow(/MYSQL_ROOT_PASSWORD/);
  expect(() => readConfig(chat, {})).toThrow(/OPENAI_API_KEY/);
});
it("uses Responses and records actual usage", async () => {
  request.mockResolvedValueOnce(completion("High risk"));
  expect(await generate(false)).toBe("High risk");
  expect(String(request.mock.calls[0]![0])).toBe(
    "https://api.openai.com/v1/responses",
  );
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('"total_tokens":22'),
  );
});
it("validates a strict structured response", async () => {
  const expected = { risk: "high", reason: "No rollback test" };
  request.mockResolvedValueOnce(completion(JSON.stringify(expected)));
  expect(await generate(true)).toEqual(expected);
  expect(
    JSON.parse(String(request.mock.calls[0]![1]?.body)).text.format,
  ).toMatchObject({ type: "json_schema", strict: true });
});
it("rejects invalid output and omits missing usage and error content", async () => {
  request.mockResolvedValueOnce(
    Response.json({ error: { message: "mock-secret" } }, { status: 401 }),
  );
  await expect(generate(false)).rejects.toThrow();
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining('"status":401'),
  );
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
    /mock-secret|usage/,
  );
  request.mockResolvedValueOnce(completion('{"risk":"unknown"}'));
  await expect(generate(true)).rejects.toThrow();
});
it("sends single and batch documents and a query, logging usage without full vectors", async () => {
  request
    .mockResolvedValueOnce(vectors([1, 0, 0]))
    .mockResolvedValueOnce(vectors([0, 1, 0], [0, 0, 1]))
    .mockResolvedValueOnce(vectors([1, 0, 0]));
  const result = await embedExample(false);
  expect(result.search).toMatchObject({ dimensions: 3, sample: [1, 0] });
  expect(
    request.mock.calls.map(([, init]) => {
      const { input, dimensions } = JSON.parse(String(init?.body));
      expect(dimensions).toBe(3);
      return Array.isArray(input) ? input.length : "query";
    }),
  ).toEqual([1, 2, "query"]);
  expect(console.log).toHaveBeenCalledWith(
    expect.stringContaining('"prompt_tokens":7'),
  );
});
it("ranks by cosine, retaining document identity", async () => {
  request
    .mockResolvedValueOnce(vectors([1, 0, 0], [0, 2, 0], [0, -1, 0]))
    .mockResolvedValueOnce(vectors([0, 1, 0]));
  const result = await embedExample(true);
  expect(result.results?.map((r) => [r.id, r.score])).toEqual([
    ["database", 1],
    ["deploy", 0],
    ["ui", -1],
  ]);
  expect(() => cosine([0], [1])).toThrow();
  expect(() => cosine([1], [1, 2])).toThrow();
});
