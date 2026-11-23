# Repository Guidelines

## Project Structure & Module Organization
PrintForge is a browser-based parametric CAD application for 3D printing, using React, Three.js, Zustand, and Manifold WASM.

- `src/ui/` contains React panels; `src/viewport/` manages the Three.js scene.
- `src/kernel/` implements geometry, print analysis, and worker RPC. Keep expensive geometry work in the worker.
- `src/shared/catalog.js` defines generator parameters and defaults shared by UI and kernel; `src/shared/standards/` holds engineering tables.
- `src/io/` handles STL, 3MF, and SVG; `src/mech/` handles assemblies and kinematics.
- `src/store.js`, `src/engine.js`, and `src/ops.js` coordinate state, evaluation, and user operations.
- `test/` contains kernel tests and regression fixtures; `public/fonts/` contains bundled fonts. `dist/` is generated build output.

## Build, Test, and Development Commands
- `npm ci`: install dependencies from `package-lock.json`.
- `npm run dev`: start the Vite development server, normally at `http://localhost:5173`.
- `npm test`: run `test/kernel.test.mjs` directly in Node.
- `npm run build`: generate the static application in `dist/`.
- `npm run preview`: serve the production build locally.

Use an HTTP server; opening HTML directly from disk does not support the worker/WASM setup.

## Coding Style & Naming Conventions
Follow existing JavaScript ES module conventions: two-space indentation, single-quoted strings, and semicolons. Use PascalCase for React component files, camelCase for functions and variables, and descriptive domain-based module names. Include `.js` extensions in JavaScript imports. No formatter or lint script is configured; match surrounding code and avoid unrelated reformatting. Preserve Portuguese UI terminology.

## Testing Guidelines
The test suite uses a custom assertion helper and direct kernel calls, with no dedicated test framework or coverage threshold. Add regression checks to `test/kernel.test.mjs` for geometry or mechanics changes, including volumes, dimensions, warnings, and compatibility where relevant. Review changes to `test/legacy-volumes.json` carefully. Run `npm test` and `npm run build` before submitting; manually verify affected UI flows.

## Commit & Pull Request Guidelines
Git history is unavailable in this checkout, so existing commit conventions cannot be verified. Use concise, imperative subjects, such as `Fix threaded-hole clearance`. Keep changes focused. PR descriptions should explain the behavior change, link related issues, report validation, and include screenshots for visible UI changes.
