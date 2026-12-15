# 4D Toybox coverage

The opt-in report instruments the two authored runtime TypeScript files in a temporary checkout. It merges geometry unit tests and the existing real localhost browser smoke with assertions for invalid radii, delayed recovery after tossing a toy, and closing the debug panel. It excludes generated bundles, dependencies, and tests themselves. The report does not enforce a threshold.

From the repository root with Node.js 24+, Git and tar:

```sh
npm ci
npm ci --prefix .github/test-fixtures/toybox-coverage --ignore-scripts
npx playwright install chromium --only-shell
node .github/test-fixtures/toybox-coverage/report.cjs
```

Set `TOYBOX_CHROMIUM` to use an existing Chromium binary. The report uses the localhost Vite entry and does not run the separate file-launch test.

The PR job runs the same reporter as a non-blocking step after the existing
checks. Its expanded browser cases verify resize and reset, invalid selection,
missing app shell or controls, and unavailable WebGL; all use isolated
localhost pages. Generated releases and file-launch behavior are unchanged.

The latest report measures 235/235 lines and 70/71 branches (98.59%).
The only unhit branch is a null button-label fallback; native button
`textContent` returns a string even if empty. A raw map can be written by
passing a destination filename to the report command.
