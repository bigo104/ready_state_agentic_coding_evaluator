import {
  ask,
  compare,
  initializeHybrid,
  hybridStatus,
  search,
  parseStrategy,
  collectionStatus,
  connect,
  evaluate,
  ingest,
  inspect,
  RagError,
  retrieve,
} from "@readystate/rag";
import { ConfigError } from "@readystate/config";

async function execute(action: string, args: string[]) {
  const store = connect();
  const [question = "", documentId] = args;
  switch (action) {
    case "rag:status":
      return collectionStatus(store);
    case "rag:inspect":
      return inspect(store);
    case "rag:ingest": {
      if (args.length && args.join(" ") !== "--sync")
        throw new RagError("Only --sync is supported");
      const result = await ingest(
        store,
        args.includes("--sync") ? "sync" : "update",
      );
      if (result.documentsFailed) process.exitCode = 1;
      return result;
    }
    case "rag:hybrid:init":
      if (args.length === 0) return initializeHybrid(store);
      if (args.length === 1 && question === "--embed-missing")
        return initializeHybrid(store, "embed-missing");
      throw new RagError("Only --embed-missing is supported");
    case "rag:hybrid:status":
      return hybridStatus(store);
    case "rag:compare":
      return compare(store);
    case "rag:search":
      if (question === "--strategy") {
        const [, value, text = "", id] = args;
        if (args.length > 4)
          throw new RagError(
            "Quote the question and provide at most one document ID",
          );
        return search(
          store,
          text,
          parseStrategy(value),
          id ? { documentId: id } : {},
        );
      }
      if (args.some((v) => v.startsWith("--strategy")))
        throw new RagError("Use --strategy NAME before the question");
      return retrieve(store, question, documentId ? { documentId } : {});
    case "rag:ask":
      return ask(store, question);
    case "rag:evaluate":
      return evaluate(store);
    case "rag:live": {
      const result = await ask(
        store,
        "Which previous ECS task definition is recorded for amber-runner?",
      );
      if (
        !result.sourceIds.includes("ecs") ||
        !result.answer.includes("amber-worker:41")
      )
        throw new RagError(
          "Expected the ECS fixture and its recorded revision",
        );
      return result;
    }
    default:
      throw new RagError("Unknown RAG command");
  }
}
export async function runRag(action: string, args: string[]) {
  try {
    console.log(JSON.stringify(await execute(action, args), null, 2));
  } catch (error) {
    console.error(
      error instanceof ConfigError || error instanceof RagError
        ? error.message
        : "RAG failed. Check operation metrics, Qdrant connectivity and fixture payloads.",
    );
    process.exitCode = 1;
  }
}
