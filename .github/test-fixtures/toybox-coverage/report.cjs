const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createCoverageMap} = require('istanbul-lib-coverage');
const {createInstrumenter} = require('istanbul-lib-instrument');

const root = path.resolve(__dirname, '../../..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'toybox-coverage-'));
const stage = path.join(temp, 'scene');
const scope = ['src/geometry.ts', 'src/main.ts'];
const map = createCoverageMap({});
const locate = (name) => path.join(stage, name);
function replace(file, before, after) {
  const p = locate(file);
  const text = fs.readFileSync(p, 'utf8');
  assert.equal(text.split(before).length, 2, 'Unexpected coverage anchor in ' + file);
  fs.writeFileSync(p, text.replace(before, after));
}
function run(entry, args) {
  execFileSync(process.execPath, [path.join(root, 'node_modules', entry), ...args], {
    cwd: stage, stdio: 'inherit', timeout: 120000,
    env: {...process.env, CI:'1', TOYBOX_COVERAGE_COUNTERS:temp}
  });
}
try {
  fs.mkdirSync(stage);
  const source = path.join(temp, 'source.tar');
  fs.writeFileSync(source, execFileSync('git', ['archive', 'HEAD'], {cwd:root,maxBuffer:32*1024*1024}));
  execFileSync('tar', ['-xf', source, '-C', stage], {stdio:'inherit'});
  fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules')), locate('node_modules'), 'junction');
  assert.deepEqual(fs.readdirSync(locate('src')).filter(f=>f.endsWith('.ts')&&!f.endsWith('.test.ts')&&!f.endsWith('.d.ts')).map(f=>'src/'+f).sort(), scope);
  for (const name of scope) {
    const instrument = createInstrumenter({esModules:true,coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false,parserPlugins:['typescript']});
    fs.writeFileSync(locate(name), instrument.instrumentSync(fs.readFileSync(locate(name),'utf8'),name));
    map.addFileCoverage(instrument.lastFileCoverage());
  }
  fs.appendFileSync(locate('src/geometry.test.ts'), `
import { afterAll } from 'vitest';
import { writeFileSync } from 'node:fs';
it("rejects nonpositive hypersphere radii", () => {
  for (const radius of [0, -1]) {
    expect(() => hypersphereSlice(radius, 0)).toThrow("Hypersphere radius must be positive.");
  }
});
afterAll(() => writeFileSync(process.env.TOYBOX_COVERAGE_COUNTERS + '/unit.json', JSON.stringify(globalThis.__coverage__)));
`);
  const spec = 'tests/e2e/hypersphere.spec.ts';
  // Run the same application via its Vite entry so the authored coverage counters load.
  replace(spec, 'await page.goto("/");', 'await page.goto("/src/vite-entry.html");');
  replace(spec, 'consoleErrors.push(message.text());', 'if (!message.location().url.endsWith("/favicon.ico")) consoleErrors.push(message.text());');
  replace(spec, '  await page.getByTestId("toss-selected").click();', `
  await page.getByTestId("offset-slider").fill("0.5");
  await page.getByTestId("toss-selected").click();
  await expect(page.getByTestId("offset-slider")).toHaveValue("0");`);
  replace(spec, '  expect(consoleErrors).toEqual([]);', `
  await page.getByTestId("debug-toggle").click();
  await expect(page.getByTestId("debug-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("debug-toggle")).toHaveText("Show Debug");
  expect(consoleErrors).toEqual([]);`);
  fs.appendFileSync(locate(spec), `
test("resize redraws, reset restores the selected toy, and invalid selections fail explicitly", async ({page}) => {
  await page.goto("/src/vite-entry.html");
  await page.getByTestId("debug-toggle").click();
  await page.getByTestId("offset-slider").fill("0.75");
  await page.getByTestId("rotate-xw").click();
  await page.getByTestId("reset-selected").click();
  await expect(page.getByTestId("offset-slider")).toHaveValue("0");
  await expect(page.getByTestId("xw-rotation")).toHaveText("0.00");
  const canvas = page.locator("#toybox-canvas");
  const width = await canvas.evaluate(el => el.width);
  await page.setViewportSize({width:960,height:720});
  await expect.poll(() => canvas.evaluate(el => el.width)).not.toBe(width);

  const toy = page.getByRole("button", {name:"Tesseract"});
  await toy.evaluate(el => delete el.dataset.toy);
  await toy.click();
  await expect(page.getByTestId("selected-toy")).toHaveText("Hypersphere");
  const failure = page.waitForEvent("pageerror");
  await toy.evaluate(el => {el.dataset.toy = "unknown-fixture";});
  await toy.click();
  expect((await failure).message).toContain("Unknown selected toy: unknown-fixture");
});

for (const scenario of [
  ["missing app shell", "#app", "App root is missing."],
  ["missing required control", "#reset-selected", "Toybox controls are missing."],
  ["unavailable WebGL", null, "WebGL is unavailable."],
]) {
  test(scenario[0] + " fails with a clear diagnostic", async ({page}) => {
    await page.addInitScript(selector => {
      if (selector) {
        const query = Document.prototype.querySelector;
        Document.prototype.querySelector = function (value) {
          return value === selector ? null : query.call(this,value);
        };
      } else {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
          return kind === "webgl" || kind === "webgl2" ? null : getContext.call(this,kind,...rest);
        };
      }
    },scenario[1]);
    const failure = page.waitForEvent("pageerror");
    await page.goto("/src/vite-entry.html");
    expect((await failure).message).toBe(scenario[2]);
    if (!scenario[1]) await expect(page.getByRole("alert")).toContainText("WebGL is required");
  });
}

import { writeFileSync } from 'node:fs';
test.afterEach(async ({page}, info) => {
  if (info.status !== 'passed') return;
  const data = await page.evaluate(() => globalThis.__coverage__);
  expect(data).toBeTruthy();
  writeFileSync(process.env.TOYBOX_COVERAGE_COUNTERS + '/browser-' + info.title.replace(/[^a-z0-9]+/gi,'-') + '.json', JSON.stringify(data));
});
`);
  replace('playwright.config.ts', '    trace: "on-first-retry"', `    trace: "off",
    launchOptions: {
      executablePath: process.env.TOYBOX_CHROMIUM || undefined,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"]
    }`);
  run('vitest/vitest.mjs', ['run']);
  run('@playwright/test/cli.js', ['test','hypersphere.spec.ts','--workers','1','--reporter','line']);
  const reports = fs.readdirSync(temp).filter(name=>name.startsWith('browser-') && name.endsWith('.json'));
  assert.equal(reports.length,5,'all browser scenarios must produce coverage');
  for (const file of ['unit.json',...reports]) {
    const counters=JSON.parse(fs.readFileSync(path.join(temp,file),'utf8'));
    assert.ok(Object.keys(counters).length>0,'coverage was collected: '+file);
    for(const [name,data] of Object.entries(counters)){
      assert.ok(scope.includes(name),'authored source only');
      const baseline=map.fileCoverageFor(name).data;
      for(const key of ['statementMap','fnMap','branchMap'])assert.equal(JSON.stringify(data[key]),JSON.stringify(baseline[key]),name+' '+key);
    }
    map.merge(counters);
  }
  assert.deepEqual(map.files().sort(), scope);
  const {lines,branches}=map.getCoverageSummary().data;
  if (process.argv[2]) fs.writeFileSync(path.resolve(process.argv[2]), JSON.stringify(map.toJSON()));
  console.log(JSON.stringify({scope,lines,branches},null,2));
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
