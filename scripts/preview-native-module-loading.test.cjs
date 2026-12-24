const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const ts = require("typescript");

// Match the Vercel Node builder's default NodeNext emit for a CommonJS
// package. Unlike tsx, native Node cannot resolve extensionless import().
const options = {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2021,
  esModuleInterop: true,
};
const root = path.resolve(__dirname, "..");
const relativeImport = name => name.startsWith("./") || name.startsWith("../");

function compileGraph(entry, output, seen = new Set()) {
  const sourceFile = path.resolve(root, entry);
  if (seen.has(sourceFile)) return;
  seen.add(sourceFile);
  const source = fs.readFileSync(sourceFile, "utf8");
  const ext = path.extname(sourceFile);
  const emitted = /\.tsx?$/.test(ext)
    ? ts.transpileModule(source, { fileName: sourceFile, compilerOptions: options }).outputText
    : source;
  const destination = path.join(output, path.relative(root, sourceFile).replace(/\.tsx?$/, ".js"));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, emitted);
  for (const specifier of ts.preProcessFile(source, true, true).importedFiles.map(x => x.fileName)) {
    if (!relativeImport(specifier)) continue;
    const direct = path.resolve(path.dirname(sourceFile), specifier);
    const candidate = fs.existsSync(direct) && fs.statSync(direct).isFile()
      ? direct
      : ts.resolveModuleName(specifier, sourceFile, { ...options, allowJs: true }, ts.sys).resolvedModule?.resolvedFileName;
    // Type-only imports need not exist at runtime.
    if (candidate && !candidate.endsWith(".d.ts") && path.resolve(candidate).startsWith(root + path.sep))
      compileGraph(path.relative(root, candidate), output, seen);
  }
}

test("compiled server handler resolves scoped Blob through native Node, and scope still fails closed", () => {
  const directory = fs.mkdtempSync(path.join(root, ".preview-native-module-test-"));
  try {
    compileGraph("api/library-config.ts", directory);
    fs.writeFileSync(path.join(directory, "package.json"), '{"type":"commonjs"}');
    const compiled = path.join(directory, "lib/librarySharing/storage.js");
    const fixed = fs.readFileSync(compiled, "utf8");
    const before = fixed.replaceAll('import("../scopedBlob.js")', 'import("../scopedBlob")');
    assert.notEqual(before, fixed, "negative control must recreate the old import");
    const child = `
      const assert = require("node:assert/strict");
      const path = require("node:path");
      const { MockAgent, setGlobalDispatcher } = require(require.resolve("undici", {
        paths: [require.resolve("@vercel/blob")]
      }));
      const directory = process.argv[1];
      const negative = process.argv[2] === "before";
      const token = "vercel_blob_rw_Preview123_synthetic";
      const libraryId = "synthetic-native-preview";
      Object.assign(process.env, {
        VERCEL: "1", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
        NOVELIDEAS_PRODUCTION_BLOB_STORE_ID: "store_Production456",
        NOVELIDEAS_PREVIEW_BLOB_STORE_ID: "store_Preview123",
        BLOB_STORE_ID: "store_Preview123", BLOB_READ_WRITE_TOKEN: token,
      });
      const mock = new MockAgent();
      mock.disableNetConnect();
      setGlobalDispatcher(mock);
      globalThis.fetch = async () => { throw new Error("Unexpected fetch outside isolated transport"); };
      const handler = require(path.join(directory, "api/library-config.js")).default;
      async function get() {
        const res = {
          statusCode: 200,
          setHeader() {},
          status(code) { this.statusCode = code; return this; },
          json(body) { this.body = body; return this; },
        };
        await handler({ method: "GET", headers: {}, query: { libraryId },
          url: "/api/library-config?libraryId=" + libraryId }, res);
        return res;
      }
      (async () => {
        if (negative) {
          const result = await get();
          assert.equal(result.statusCode, 500);
          assert.equal(result.body.error, "internal_server_error");
        } else {
          // Preview maps both access modes to the same private, uncached endpoint.
          mock.get("https://preview123.private.blob.vercel-storage.com")
            .intercept({ method: "GET", path: "/libraries/" + libraryId + "/config.json?cache=0",
              headers: { authorization: "Bearer " + token } })
            .reply(404, "").times(2);
          const result = await get();
          assert.equal(result.statusCode, 404);
          assert.equal(result.body.error, "config_not_found");
          mock.assertNoPendingInterceptors();
          process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_Production456_synthetic";
          const rejected = await get();
          assert.equal(rejected.statusCode, 503);
          assert.equal(rejected.body.error, "preview_blob_scope_unverified");
        }
        await mock.close();
      })().catch(error => { console.error(error); process.exitCode = 1; });
    `;
    // Do not inherit any application credentials or development loaders.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      /^(PATH|SystemRoot|WINDIR|TEMP|TMP|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|COMSPEC|PATHEXT)$/i.test(name)));
    function run(mode) {
      const result = spawnSync(process.execPath, ["-e", child, directory, mode], {
        cwd: root, env, encoding: "utf8", timeout: 60000,
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      return result;
    }
    fs.writeFileSync(compiled, before);
    assert.match(run("before").stderr, /ERR_MODULE_NOT_FOUND/);
    fs.writeFileSync(compiled, fixed);
    assert.doesNotMatch(run("after").stderr, /ERR_MODULE_NOT_FOUND/);
  } finally {
    assert.equal(path.dirname(directory), root);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("all scoped Blob dynamic imports use the emitted JavaScript specifier", () => {
  for (const relative of ["lib/librarySharing/storage.ts", "lib/gamePlaytest/repository.ts",
    "lib/humanReview/BlobHumanReviewRepository.ts", "lib/mediaMania/evidenceStorage.ts",
    "lib/realSessionOverlapAudit.ts", "lib/swipeCardPerformance.ts"]) {
    const source = fs.readFileSync(path.join(root, relative), "utf8");
    assert.match(source, /import\(["'][.\/]+scopedBlob\.js["']\)/, relative);
    assert.doesNotMatch(source, /import\(["'][.\/]+scopedBlob["']\)/, relative);
  }
});
