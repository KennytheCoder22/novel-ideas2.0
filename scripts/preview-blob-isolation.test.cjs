const assert = require("node:assert/strict");
const test = require("node:test");
const { MockAgent, getGlobalDispatcher, setGlobalDispatcher } = require(
  require.resolve("undici", { paths: [require.resolve("@vercel/blob")] })
);
const scope = require("../lib/blobStorageScope.ts");
const blob = require("../lib/scopedBlob.ts");
const { recordSharedLibraryCollectionUrl, loadSharedLibraryCollectionResult } = require("../lib/librarySharing/storage.ts");

const previewToken = "vercel_blob_rw_Preview123_synthetic";
const productionToken = "vercel_blob_rw_Production456_synthetic";
const settings = {
  VERCEL: "1", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
  NOVELIDEAS_PRODUCTION_BLOB_STORE_ID: "store_Production456",
  NOVELIDEAS_PREVIEW_BLOB_STORE_ID: "store_Preview123",
  BLOB_STORE_ID: "store_Preview123", BLOB_READ_WRITE_TOKEN: previewToken,
  VERCEL_BLOB_API_URL: undefined, NEXT_PUBLIC_VERCEL_BLOB_API_URL: undefined,
  VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API: undefined,
  NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API: undefined,
};
function assign(values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}
test("preview scope rejects shared credentials, missing configuration, endpoint overrides and cross-store paths", async () => {
  const old = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  const prior = getGlobalDispatcher();
  const mock = new MockAgent();
  mock.disableNetConnect();
  setGlobalDispatcher(mock);
  try {
    assign(settings);
    assert.equal(scope.requirePreviewBlobScope(), previewToken);
    assert.equal(scope.requirePreviewBlobScope(previewToken, ["https://preview123.private.blob.vercel-storage.com/synthetic.json"]), previewToken);
    assert.throws(scope.rejectHostedPreviewPostgres, /preview_postgres_not_configured/);
    for (const settingsOverride of [
      { BLOB_READ_WRITE_TOKEN: productionToken },
      { BLOB_STORE_ID: "store_Production456" },
      { BLOB_STORE_ID: undefined },
      { BLOB_READ_WRITE_TOKEN: undefined },
      { NOVELIDEAS_PREVIEW_BLOB_STORE_ID: undefined },
      { NOVELIDEAS_PRODUCTION_BLOB_STORE_ID: "store_Preview123" },
      { VERCEL_BLOB_API_URL: "https://invalid.example" },
      { NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API: "1" },
    ]) {
      assign(settings); assign(settingsOverride);
      assert.throws(() => scope.requirePreviewBlobScope(), /preview_blob_scope_unverified/);
      for (const operation of [
        () => blob.get("synthetic.json", { access: "private" }),
        () => blob.put("synthetic.json", "synthetic", { access: "private" }),
        () => blob.head("synthetic.json"), () => blob.del("synthetic.json"),
        async () => blob.list(),
      ]) await assert.rejects(operation, /preview_blob_scope_unverified/);
    }
    assign(settings);
    const remote = "https://production456.private.blob.vercel-storage.com/synthetic.json";
    const publicRemote = "https://production456.public.blob.vercel-storage.com/synthetic.json";
    await assert.rejects(() => blob.get(remote, { access: "private" }), /preview_blob_scope_unverified/);
    await assert.rejects(() => blob.head(remote), /preview_blob_scope_unverified/);
    await assert.rejects(() => blob.del(["synthetic.json", remote]), /preview_blob_scope_unverified/);
    await assert.rejects(() => blob.put("synthetic.json", "synthetic", { access: "private", token: productionToken }), /preview_blob_scope_unverified/);
    for (const pointer of [remote, publicRemote, "//production456.public.blob.vercel-storage.com/synthetic.json",
      "https://preview123.public.blob.vercel-storage.com/synthetic.json", "https://unrelated.example/synthetic.json",
      "synthetic.json", "https://preview123.private.blob.vercel-storage.com@production456.private.blob.vercel-storage.com/synthetic.json"]) {
      assert.throws(() => scope.requirePreviewBlobUrl(pointer), /preview_blob_scope_unverified/);
      await assert.rejects(() => recordSharedLibraryCollectionUrl("synthetic-library", pointer), /preview_blob_scope_unverified/);
    }
    assert.doesNotThrow(() => scope.requirePreviewBlobUrl("https://preview123.private.blob.vercel-storage.com/synthetic.json"));
    for (const env of ["development", "preview", "staging"]) {
      assign({ VERCEL_ENV: env, VERCEL_TARGET_ENV: env, BLOB_READ_WRITE_TOKEN: productionToken });
      assert.throws(() => scope.requirePreviewBlobScope(), /preview_blob_scope_unverified/);
    }
    assign({ VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production" });
    assert.equal(scope.requirePreviewBlobScope(), undefined);
    assign({ VERCEL: undefined, VERCEL_ENV: undefined, VERCEL_TARGET_ENV: undefined });
    assert.equal(scope.requirePreviewBlobScope(), undefined);
  } finally {
    assign(old);
    setGlobalDispatcher(prior);
    await mock.close();
  }
});

test("verified scope actually uses private fresh transport and explicit preview token", async () => {
  const old = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  const prior = getGlobalDispatcher();
  const mock = new MockAgent();
  mock.disableNetConnect();
  setGlobalDispatcher(mock);
  try {
    assign(settings);
    mock.get("https://preview123.private.blob.vercel-storage.com")
      .intercept({ method: "GET", path: "/synthetic.json?cache=0", headers: { authorization: "Bearer " + previewToken } })
      .reply(200, JSON.stringify({ synthetic: true }));
    const result = await blob.get("synthetic.json", { access: "public" });
    assert.deepEqual(JSON.parse(await new Response(result.stream).text()), { synthetic: true });
    mock.assertNoPendingInterceptors();
  } finally {
    assign(old);
    setGlobalDispatcher(prior);
    await mock.close();
  }
});

test("a preview pointer read cannot return a production collection URL to the browser", async () => {
  const old = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  const prior = getGlobalDispatcher();
  const mock = new MockAgent();
  mock.disableNetConnect();
  setGlobalDispatcher(mock);
  try {
    assign(settings);
    const prefix = "libraries/synthetic-library/collection-pointers/";
    const pathname = prefix + "fixture.json";
    const base = "https://preview123.private.blob.vercel-storage.com";
    mock.get("https://vercel.com").intercept({
      method: "GET", path: "/api/blob?" + new URLSearchParams({ limit: "1000", prefix }),
      headers: { authorization: "Bearer " + previewToken },
    }).reply(200, { blobs: [{ pathname, url: base + "/" + pathname, size: 100, uploadedAt: "2026-01-01T00:00:00Z" }], hasMore: false });
    mock.get(base).intercept({
      method: "GET", path: "/" + pathname + "?cache=0", headers: { authorization: "Bearer " + previewToken },
    }).reply(200, JSON.stringify({ blobUrl: "https://production456.public.blob.vercel-storage.com/synthetic.json" }));
    await assert.rejects(loadSharedLibraryCollectionResult("synthetic-library"), /preview_blob_scope_unverified/);
    mock.assertNoPendingInterceptors();
  } finally {
    assign(old);
    setGlobalDispatcher(prior);
    await mock.close();
  }
});
