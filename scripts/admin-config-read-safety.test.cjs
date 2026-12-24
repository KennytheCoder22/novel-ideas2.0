const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const auth = require("../lib/adminAuthorizationServer.ts");
const authHandler = require("../api/admin-auth.ts").default;
const configHandler = require("../api/library-config.ts").default;
const collectionHandler = require("../api/local-collection.ts").default;
const diagnosticsHandler = require("../api/local-collection-diagnostics.ts").default;
const storage = require("../lib/librarySharing/storage.ts");

const id = "preflight-synthetic";
function response() {
  return {
    statusCode: 200, body: null,
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}
async function call(handler, method, body = {}) {
  const res = response();
  await handler({ method, url: "/api/test", query: { libraryId: id }, headers: {}, body }, res);
  return res;
}
async function assertLocked() {
  const status = await call(authHandler, "GET");
  assert.equal(status.statusCode, 503);
  assert.equal(status.body.authorized, false);
  assert.equal((await call(authHandler, "POST", { pin: "123456" })).statusCode, 503);
  assert.equal((await call(configHandler, "POST", {
    config: { library: { id }, admin: { pinEnabled: false } },
  })).statusCode, 503);
  const collection = await call(collectionHandler, "POST", {});
  assert.equal(collection.statusCode, 503);
  assert.equal(collection.body.activeArtifactState, "previous_retained");
  assert.equal((await call(diagnosticsHandler, "GET")).statusCode, 503);
  assert.equal((await call(diagnosticsHandler, "POST")).statusCode, 503);
}

test("actual filesystem read failures lock admin routes; confirmed absence still permits new library setup", async () => {
  const oldCwd = process.cwd();
  const previous = { token: process.env.BLOB_READ_WRITE_TOKEN, vercel: process.env.VERCEL };
  const tmp = path.resolve(os.tmpdir());
  const directory = fs.mkdtempSync(path.join(tmp, "ni-admin-preflight-"));
  try {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.VERCEL;
    process.chdir(directory);
    assert.deepEqual(await auth.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
    assert.equal((await call(diagnosticsHandler, "GET")).statusCode, 503);
    await storage.saveSharedLibraryConfig(id, { library: { id }, admin: { pinEnabled: false } });
    const configPath = storage.getSharedLibraryConfigStorageTrace(id).configFilePath;
    assert.deepEqual(await auth.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
    for (const invalid of [
      "{ truncated",
      JSON.stringify({ payload: [] }),
      JSON.stringify({ payload: { admin: "unknown" } }),
      JSON.stringify({ payload: { admin: { pinEnabled: "true" } } }),
    ]) {
      fs.writeFileSync(configPath, invalid);
      await assertLocked();
      assert.equal(fs.readFileSync(configPath, "utf8"), invalid);
    }
    fs.unlinkSync(configPath);
    fs.mkdirSync(configPath);
    await assertLocked();
    assert.ok(fs.statSync(configPath).isDirectory());
    fs.rmdirSync(configPath);
    process.env.VERCEL = "1";
    await assertLocked();
    delete process.env.VERCEL;
    assert.equal((await call(configHandler, "POST", {
      config: { library: { id }, admin: { pinEnabled: false } },
    })).statusCode, 200);
    const configDir = path.dirname(configPath);
    // A missing canonical YVHS configuration may use the legacy alias,
    // but an unreadable canonical configuration must not fall back to it.
    fs.writeFileSync(path.join(configDir, "y.json"), JSON.stringify({
      payload: { library: { id: "y" }, admin: { pinEnabled: true } },
    }));
    assert.deepEqual(await auth.adminPinProtectionState("yvhs"), {
      pinEnabled: true, verifierConfigured: false,
    });
    fs.writeFileSync(path.join(configDir, "yvhs.json"), "{ truncated");
    await assert.rejects(auth.adminPinProtectionState("yvhs"), /library_config_unavailable/);
  } finally {
    process.chdir(oldCwd);
    for (const [key, value] of [["BLOB_READ_WRITE_TOKEN", previous.token], ["VERCEL", previous.vercel]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    assert.equal(path.dirname(path.resolve(directory)), tmp);
    assert.ok(path.basename(directory).startsWith("ni-admin-preflight-"));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("real Blob SDK transport distinguishes a confirmed missing object from access-mode miss and read failure", async () => {
  // Use the SDK's installed HTTP client, not a replacement SDK. All real
  // network traffic is disabled; the token and store identity are synthetic.
  const { MockAgent, getGlobalDispatcher, setGlobalDispatcher } = require(
    require.resolve("undici", { paths: [require.resolve("@vercel/blob")] })
  );
  const priorDispatcher = getGlobalDispatcher();
  const original = { token: process.env.BLOB_READ_WRITE_TOKEN, api: process.env.VERCEL_BLOB_API_URL };
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_authreview_synthetic";
  process.env.VERCEL_BLOB_API_URL = "https://vercel.com/api/blob";
  const publicPool = agent.get("https://authreview.public.blob.vercel-storage.com");
  const privatePool = agent.get("https://authreview.private.blob.vercel-storage.com");
  const apiPool = agent.get("https://vercel.com");
  const pathname = `libraries/${id}/config.json`;
  const metaPath = "/api/blob?" + new URLSearchParams({ url: pathname });
  let privateStatus = 403;
  let privateBody = "";
  let metaStatus = 403;
  let metaBody = { error: { code: "forbidden" } };
  publicPool.intercept({ method: "GET", path: "/" + pathname }).reply(404, "").persist();
  privatePool.intercept({ method: "GET", path: "/" + pathname + "?cache=0" })
    .reply(() => ({ statusCode: privateStatus, data: privateBody })).persist();
  apiPool.intercept({ method: "GET", path: metaPath })
    .reply(() => ({ statusCode: metaStatus, data: JSON.stringify(metaBody) })).persist();
  try {
    await assertLocked(); // public 404 + private 403 + metadata forbidden
    metaStatus = 200;
    metaBody = { pathname }; // metadata says config exists, content unavailable
    await assertLocked();
    metaStatus = 404;
    metaBody = { error: { code: "store_not_found" } };
    await assertLocked(); // missing store is not missing configuration
    metaBody = { error: { code: "not_found" } };
    privateStatus = 404;
    assert.deepEqual(await auth.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
    privateStatus = 200;
    privateBody = JSON.stringify({ config: { library: { id }, admin: { pinEnabled: false } } });
    assert.deepEqual(await auth.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
    privateBody = "{ malformed";
    await assertLocked();
  } finally {
    setGlobalDispatcher(priorDispatcher);
    await agent.close();
    for (const [key, value] of [["BLOB_READ_WRITE_TOKEN", original.token], ["VERCEL_BLOB_API_URL", original.api]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
