import { mysql, readConfig } from "@readystate/config";
try {
  readConfig(mysql);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
