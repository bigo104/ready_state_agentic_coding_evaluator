import { ConfigError, readConfig, tracing } from "@readystate/config";

async function main(command: string | undefined) {
  const commands = ["chat", "structured", "embeddings", "similarity"];

  if (
    !command?.startsWith("rag:") &&
    command !== "smoke" &&
    !commands.includes(command ?? "")
  ) {
    console.log("Choose " + commands.join(", ") + " or smoke");
    process.exitCode = 1;
    return;
  }
  const config = readConfig(tracing, {
    ...process.env,
    LANGSMITH_TRACING: process.env.LANGSMITH_TRACING ?? "false",
  });

  // Set both flags before loading LangChain to neutralize legacy opt-ins.
  process.env.LANGSMITH_TRACING = process.env.LANGCHAIN_TRACING_V2 =
    config.LANGSMITH_TRACING;

  if (config.LANGSMITH_TRACING === "true")
    process.env.LANGSMITH_PROJECT = config.LANGSMITH_PROJECT;

  if (command?.startsWith("rag:")) {
    const { runRag } = await import("./rag.js");
    return runRag(command, process.argv.slice(3));
  }
  const { generate, embedExample } = await import("@readystate/ai");

  for (const action of command === "smoke" ? commands.slice(0, 3) : [command]) {
    const output =
      action === "chat" || action === "structured"
        ? await generate(action === "structured")
        : await embedExample(action === "similarity");
    console.log(JSON.stringify(output, null, 2));
  }
}

main(process.argv[2]).catch((error) => {
  console.error(
    error instanceof ConfigError
      ? error.message
      : "Demo failed. Check operation metrics and model settings.",
  );
  process.exitCode = 1;
});
