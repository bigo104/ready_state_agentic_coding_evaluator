import { z } from "zod";

const required = z.string().trim().min(1);
const port = z.coerce.number().int().min(1).max(65535);
const provider = z.object({ OPENAI_API_KEY: required });

export const chat = provider.extend({
  OPENAI_CHAT_MODEL: required.default("gpt-5-mini"),
});

export const embeddings = provider.extend({
  OPENAI_EMBEDDING_MODEL: required.default("text-embedding-3-small"),
  OPENAI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
});

export const tracing = z.discriminatedUnion("LANGSMITH_TRACING", [
  z.object({ LANGSMITH_TRACING: z.literal("false") }),
  z.object({
    LANGSMITH_TRACING: z.literal("true"),
    LANGSMITH_API_KEY: required,
    LANGSMITH_PROJECT: required.default("readystate-local"),
  }),
]);

export const mysql = z.object({
  MYSQL_HOST: required.default("127.0.0.1"),
  MYSQL_PORT: port.default(3306),
  MYSQL_DATABASE: required.default("readystate"),
  MYSQL_USER: required.default("readystate"),
  MYSQL_PASSWORD: required,
  MYSQL_ROOT_PASSWORD: required,
});

export function readConfig<T>(
  schema: z.ZodType<T>,
  env: NodeJS.ProcessEnv = process.env,
): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join("."));
    throw new ConfigError(
      "Missing or invalid configuration — " + fields.join(", "),
    );
  }
  return result.data;
}

export class ConfigError extends Error { }
