// Vercel entrypoint for the Express backend (set as "entrypoint" in vercel.json). Vercel bundles it into
// one file; the .mjs extension makes Node run that bundle as an ES module (a .js bundle ran as CommonJS
// and crashed on `import`). It serves the tsc build in dist/. Local development and tests use src/.
export { default } from "./dist/app.js";
