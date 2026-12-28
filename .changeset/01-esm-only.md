---
"cli-sound": major
---

The package is now ESM only, and needs Node.js 22.12 or later. `require("cli-sound")` still works there. TypeScript projects that compile to CommonJS need `"module": "nodenext"`. On older versions of Node.js, stay on 1.x.
