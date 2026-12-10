#!/usr/bin/env node
import { runCli } from "./index.js";

runCli(process.argv).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`loa error: ${message}`);
  process.exit(1);
});
