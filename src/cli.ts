import { fileURLToPath } from "node:url";
import { run } from "./app.ts";

await run(process.argv.slice(2), { logDir: fileURLToPath(new URL("../logs", import.meta.url)), uiPort: 8790 });
