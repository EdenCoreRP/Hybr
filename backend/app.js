// Vercel entrypoint for the Express backend (Vercel looks for app.js in the service root before src/).
// It serves the build output compiled by `npm run build` (dist/), sitting next to this package.json so
// Node loads it as ES modules. Local development and tests use src/ directly.
export { default } from "./dist/app.js";
