# 4D Toybox coverage

The opt-in report instruments the two authored runtime TypeScript files in a temporary checkout. It merges geometry unit tests and the existing real localhost browser smoke with assertions for invalid radii, delayed recovery after tossing a toy, and closing the debug panel. It excludes generated bundles, dependencies, and tests themselves. No threshold or CI behavior changes.

From the repository root with Node.js 24+, Git and tar:

```sh
npm ci
npm ci --prefix .github/test-fixtures/toybox-coverage --ignore-scripts
npx playwright install chromium --only-shell
node .github/test-fixtures/toybox-coverage/report.cjs
```

Set `TOYBOX_CHROMIUM` to use an existing Chromium binary. The report uses the localhost Vite entry and does not run the separate file-launch test.
