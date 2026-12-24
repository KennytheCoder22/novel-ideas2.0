const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const storage = require("../lib/librarySharing/storage.ts");
const authorization = require("../lib/adminAuthorizationServer.ts");
const configHandler = require("../api/library-config.ts").default;
const authHandler = require("../api/admin-auth.ts").default;

function response() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}
async function post(handler, body, cookie) {
  const res = response();
  await handler({ method: "POST", url: "/api/test", query: {}, headers: cookie ? { cookie } : {}, body }, res);
  return res;
}
test("failed initial PIN verifier write must not publish or lock the library configuration", async () => {
  const originalCwd = process.cwd();
  const originalToken = process.env.BLOB_READ_WRITE_TOKEN;
  const originalSecret = process.env.ADMIN_SESSION_SECRET;
  const tmpRoot = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(tmpRoot, "novelideas-pin-order-"));
  const id = "pin-order-regression";
  const initial = { library: { id, name: "Original library" }, branding: { libraryId: id, libraryName: "Original library" }, admin: { pinEnabled: false } };
  const update = { library: { id, name: "Updated library" }, branding: { libraryId: id, libraryName: "Updated library" }, admin: { pinEnabled: true, pin: "246810" } };
  const verifierPath = path.join(root, "scripts", "output", "library-sharing", "admin-verifiers", id + ".json");
  try {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.ADMIN_SESSION_SECRET = "test-only-pin-order-secret";
    process.chdir(root);
    assert.equal(storage.getSharedLibraryConfigStorageTrace(id).backend, "local_filesystem");
    await storage.saveSharedLibraryConfig(id, initial);
    // An actual filesystem write failure (not a replacement SDK or storage stub).
    fs.mkdirSync(verifierPath, { recursive: true });
    const failed = await post(configHandler, { libraryId: id, config: update });
    assert.equal(failed.statusCode, 500);
    const afterFailure = await storage.loadSharedLibraryConfigPayload(id);
    assert.equal(afterFailure.library.name, initial.library.name, "failed enrollment must not publish other changes");
    assert.equal(afterFailure.admin.pinEnabled, false, "failed enrollment must not lock out administrator");
    assert.deepEqual(await authorization.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
    fs.rmdirSync(verifierPath);
    const saved = await post(configHandler, { libraryId: id, config: update });
    assert.equal(saved.statusCode, 200);
    const enabled = await storage.loadSharedLibraryConfigPayload(id);
    assert.equal(enabled.library.name, update.library.name);
    assert.equal(enabled.admin.pinEnabled, true);
    assert.equal(enabled.admin.pin, undefined);
    assert.deepEqual(await authorization.adminPinProtectionState(id), { pinEnabled: true, verifierConfigured: true });
    assert.equal((await post(authHandler, { libraryId: id, pin: "135790" })).statusCode, 401);
    assert.equal((await post(configHandler, { libraryId: id, config: initial })).statusCode, 403);
    const login = await post(authHandler, { libraryId: id, pin: update.admin.pin });
    assert.equal(login.statusCode, 200);
    const cookie = login.headers["set-cookie"].split(";")[0];
    assert.equal((await post(configHandler, { libraryId: id, config: initial }, cookie)).statusCode, 200);
    assert.deepEqual(await authorization.adminPinProtectionState(id), { pinEnabled: false, verifierConfigured: false });
  } finally {
    process.chdir(originalCwd);
    if (originalToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = originalToken;
    if (originalSecret === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = originalSecret;
    assert.equal(path.dirname(path.resolve(root)), tmpRoot);
    assert.ok(path.basename(root).startsWith("novelideas-pin-order-"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
