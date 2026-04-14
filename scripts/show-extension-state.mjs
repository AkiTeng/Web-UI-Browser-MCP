import fs from "node:fs/promises";
import path from "node:path";

const statePath = path.join(process.cwd(), ".runtime", "extension-bridge", "latest-state.json");

try {
  const content = await fs.readFile(statePath, "utf8");
  console.log(content);
} catch (error) {
  console.error(
    `Could not read extension state at ${statePath}: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exit(1);
}

