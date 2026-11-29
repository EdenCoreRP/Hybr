// tsc does not copy package.json into dist/. On Vercel the build output folder (dist/) becomes the
// function root, so without this file Node loads the compiled backend as CommonJS and crashes on
// the first `import` (see vercel/vercel#17651).
import { writeFileSync } from "node:fs";

writeFileSync(new URL("../dist/package.json", import.meta.url), `${JSON.stringify({ type: "module" })}\n`);
