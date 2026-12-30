# Debug AI operations in VS Code

Choose **Run and Debug → Offline tests** and press F5. [The tests](../../tests/examples.test.ts) import the AI package directly, replace global fetch and spy on console output. CLI breakpoints will not fire. Use the test name and statement as anchors if line numbers move. The separate live launch is billable and unnecessary for these exercises.

Keep Watch focused on the expressions below. Avoid expanding environment variables, clients, request options, headers or raw exceptions. Never call `run()`, `invoke()` or `response.json()` from Watch. The debugger can evaluate expressions repeatedly, duplicating work or consuming a stream. Pausing also inflates measured time.

## Start here — predict the database score

In [similarity.ts](../../packages/ai/src/similarity.ts#L47), set a conditional breakpoint on `dot += x * y` with `a[1] === 2`. This isolates the database row of the test named “ranks by cosine, retaining document identity”. Add `[i, x, y, dot, left, right]` to Watch. The debugger pauses **before** the highlighted statement. Use F10 three times to apply one row, then F5 for the next hit.

Here `a` and `b` are `number[]`, respectively [0, 2, 0] and [0, 1, 0]. All six Watch inputs are numbers.

| i   | x   | y   | Before (dot, left, right) | After three assignments |
| --- | --- | --- | ------------------------- | ----------------------- |
| 0   | 0   | 0   | 0, 0, 0                   | 0, 0, 0                 |
| 1   | 2   | 1   | 0, 0, 0                   | 2, 4, 1                 |
| 2   | 0   | 0   | 2, 4, 1                   | 2, 4, 1                 |

Set the same condition on line 55. The two square roots are 2 and 1, so the score is 2 / (2 × 1) = 1. Different lengths can still give identical directions. On line 58, `score` exists. Continue to [index.ts at the return after rank](../../packages/ai/src/index.ts#L85) and inspect `results.map(r => [r.id, r.score])`. Expect database 1, deploy 0, ui −1. Those values are fixed by the mock. The text itself has no effect on this test.

## Trace one request through asynchronous code

Restart with the first exercise's breakpoints disabled. Follow “uses Responses and records actual usage” first. Paths below are relative to [packages/ai/src](../../packages/ai/src/). Use F11 to enter your callback or F5 to jump between breakpoints across awaits. F10 over an await can skip the interesting work in its promise.

| Pause before                                            | Why pause and what comes next                                                                                    | Safe Watch expression                                           | Type and expected value                                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| openai.ts:42 `new ChatOpenAI`                           | See the factory's initial state before the fetch closure captures it. Next the constructor receives its options. | `Object.keys(metrics)`                                          | `metrics: RequestMetrics`. Keys are `string[]` containing only model.                                    |
| metrics.ts:36 `await run()`                             | Timing has started. Next the callback enters index.ts.                                                           | `[operation, typeof run, metrics.status]`                       | `operation: string` is chat, `run: () => Promise<T>` is a function, `status?: number` is undefined.      |
| index.ts:34 `client.invoke(prompt)`                     | Confirm the plain text branch. Next LangChain calls the SDK.                                                     | `[structured, prompt.length]`                                   | `structured: boolean` is false, `prompt: string` has positive length.                                    |
| openai.ts:16 `metrics.status = response.status`         | The mocked response has arrived. Next the hook records HTTP status.                                              | `[response.status, response.bodyUsed]`                          | `response: Response` gives 200 (number) and false (boolean).                                             |
| openai.ts:23 `metrics.usage = body.usage`               | The clone has been parsed. Next usage and provider model are assigned.                                           | `[body.usage?.total_tokens, response.bodyUsed]`                 | `body` is parsed JSON typed as `any`. Expect 22 and false.                                               |
| openai.ts:31 `return response`                          | Confirm the original stream remains available. Next the SDK consumes it.                                         | `[metrics.status, metrics.responseModel, metrics.usage]`        | Optional number, optional string and `unknown`. Expect 200, the mock model and a usage object.           |
| metrics.ts:39 `console.log`                             | The callback has fulfilled. Next the report is serialized and the original value returned.                       | `[value, metrics.usage, Math.round(performance.now() - start)]` | `value: T` is “High risk” here. Usage has input 10, output 12, total 22. Elapsed time is a number in ms. |
| index.ts:32 `assessment.parse(result)` in the next test | See structured output before the local schema checks it. Next the validated object resolves.                     | `[result.risk, result.reason]`                                  | Risk is a low/medium/high string union and reason is a string. Expect high and “No rollback test”.       |

**Check identity.** At metrics.ts:36, observe `Object.keys(metrics)` there and at line 39. To test identity directly, in the Debug Console at line 36 enter `globalThis.__debugMetrics = metrics`. At openai.ts:31 and metrics.ts:39 watch `globalThis.__debugMetrics === metrics`. Both should be true. Remove the temporary reference with `delete globalThis.__debugMetrics` in the Debug Console. Do this only in the offline test process. The object contains the requested model and response measurements. The report spreads its fields into a new object at logging time.

## Follow vector shapes into sorting

Run “sends single and batch documents and a query” and then “ranks by cosine, retaining document identity”. The fixtures override dimensions to 3. The default live width is 1,536.

| Pause before                          | Why pause and what comes next                                                                        | Safe Watch expression                                        | Type and expected value                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| openai.ts:62 `new OpenAIEmbeddings`   | Confirm configuration before building the embedding client. Next it captures fresh metrics.          | `[dimensions, metrics.status]`                               | `dimensions: number` is 3, status is undefined.                                                                         |
| index.ts:49 `const vectors`           | Determine which method the callback will call. Arrays use embedDocuments and strings use embedQuery. | `[operation, Array.isArray(input) ? input.length : "query"]` | `input: string \| string[]`. The first test visits single 1, batch 2, query. The second visits batch 3, query.          |
| index.ts:60 `return vectors`          | Row checks have passed. Next measure logs the response.                                              | `vectors.map(v => v.length)`                                 | `vectors: number[][]`. Expect [3] for single or query, [3, 3] or [3, 3, 3] for batch.                                   |
| metrics.ts:39 `console.log` for batch | Check provider counts before the caller continues.                                                   | `metrics.usage`                                              | `unknown`. Mock embedding usage has prompt_tokens 7 and total_tokens 7. No output count is inferred.                    |
| index.ts:80 `const search`            | The query row has been extracted. Next preview copies leading values.                                | `[target.length, target.slice(0, 2), similarity]`            | `target: number[]`. Ranking test gives 3, [0, 1], true.                                                                 |
| similarity.ts:80 `return { id, ... }` | Verify input order before scoring each row. Next preview and cosine receive the full vector.         | `[i, id, vector.length, target.length]`                      | Numeric index, string ID and two numeric widths. Expect deploy, database, ui in that order, both widths 3.              |
| similarity.ts:55 `const score`        | Check both independent lengths before division. Next the finite guard runs.                          | `[dot, Math.sqrt(left), Math.sqrt(right)]`                   | Three numbers. Database gives [2, 2, 1].                                                                                |
| index.ts:85 `return {`                | Check descending scores and retained IDs. Next the outer duration is calculated.                     | `results.map(r => [r.id, r.score, r.sample.length])`         | Array of records with string ID, numeric score and dimensions, and `number[]` sample. Each preview has two coordinates. |

## Two controlled failures

- Pause at metrics.ts:46 inside the catch block during “rejects invalid output and omits missing usage and error content”. Watch `[metrics.status, typeof metrics.usage]`. The first failure has HTTP 401 and undefined usage. The malformed assessment has HTTP 200 and an object. The catch logs a category and throws a safe error in both cases.
- Pause at similarity.ts:58 with `!Number.isFinite(score)`. The zero-vector test gives `score: number` with value NaN. Watch `[left, right]` for [0, 1]. The next statement throws RangeError. The dimension mismatch test exits earlier, before the loop.

See the [execution sequence](ai-execution-flow.md) for the CLI path and [manual arithmetic](vector-mathematics.md) for a second set of inputs.
