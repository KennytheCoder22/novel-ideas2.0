const assert = require("node:assert/strict");
const test = require("node:test");
const { createCipheriv, createHash, createHmac, randomBytes } = require("node:crypto");
const { encryptCollectionDiagnostics, decryptCollectionDiagnostics } = require("../lib/librarySharing/storage.ts");
const auth = require("../lib/adminAuthorizationServer.ts");
const { dedicatedSecret } = require("../lib/credentialSeparation.ts");

const legacy = "vercel_blob_rw_TestStore123_synthetic";
const keys = ["VERCEL", "VERCEL_ENV", "VERCEL_TARGET_ENV", "BLOB_READ_WRITE_TOKEN",
  "ADMIN_SESSION_SECRET", "ADMIN_PIN_RECOVERY_SECRET", "MEDIA_MANIA_EVIDENCE_SECRET",
  "COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET", "NOVELIDEAS_SEPARATED_CREDENTIALS",
  "COLLECTION_DIAGNOSTICS_LEGACY_KEYS", "COLLECTION_DIAGNOSTICS_PREVIOUS_V2_KEYS",
  "MEDIA_MANIA_EVIDENCE_LEGACY_KEYS", "MEDIA_MANIA_EVIDENCE_PREVIOUS_SECRETS"];
const restore = (values) => {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
};
const sha = (input) => createHash("sha256").update(input).digest();
function legacyEnvelope(report, secret = legacy) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sha("novelideas:collection-diagnostics:" + secret), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(report)), cipher.final()]);
  return { schemaVersion: "encrypted_collection_diagnostics_v1", iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}
test("compatibility preserves v1 writing, decrypts independently generated v1 and v2, and fails closed", () => {
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    restore(Object.fromEntries(keys.map(k => [k, undefined])));
    process.env.BLOB_READ_WRITE_TOKEN = legacy;
    const report = { synthetic: "not a patron record", libraryId: "synthetic-library" };
    const v1 = legacyEnvelope(report);
    assert.deepEqual(decryptCollectionDiagnostics(v1), report);
    assert.equal(encryptCollectionDiagnostics(report).schemaVersion, "encrypted_collection_diagnostics_v1");
    let cookie;
    auth.issueAdminSession({ setHeader: (_, value) => { cookie = value.split(";")[0]; } }, "synthetic-library");
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie } }, "synthetic-library"), true);
    process.env.NOVELIDEAS_SEPARATED_CREDENTIALS = "1";
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie } }, "synthetic-library"), false);
    assert.throws(() => auth.issueAdminSession({ setHeader() {} }, "synthetic-library"), /admin_session_secret_unavailable/);
    assert.throws(() => encryptCollectionDiagnostics(report), /missing_collection_diagnostics_encryption_secret/);
    assert.equal(decryptCollectionDiagnostics(v1), null);
    process.env.ADMIN_SESSION_SECRET = legacy;
    assert.equal(dedicatedSecret("ADMIN_SESSION_SECRET"), "");
    process.env.ADMIN_SESSION_SECRET = "a".repeat(64);
    process.env.COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET = "a".repeat(64);
    assert.equal(dedicatedSecret("COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET"), "");
    process.env.COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET = "b".repeat(64);
    process.env.COLLECTION_DIAGNOSTICS_LEGACY_KEYS = JSON.stringify([sha("novelideas:collection-diagnostics:" + legacy).toString("base64")]);
    assert.deepEqual(decryptCollectionDiagnostics(v1), report);
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie } }, "synthetic-library"), false);
    const v2 = encryptCollectionDiagnostics(report);
    assert.equal(v2.schemaVersion, "encrypted_collection_diagnostics_v2");
    assert.deepEqual(decryptCollectionDiagnostics(v2), report);
    assert.equal(decryptCollectionDiagnostics({ ...v2, keyId: "0".repeat(16) }), null);
    assert.equal(decryptCollectionDiagnostics({ ...v2, authTag: Buffer.alloc(16).toString("base64") }), null);
    assert.equal(decryptCollectionDiagnostics({ ...v1, authTag: Buffer.alloc(16).toString("base64") }), null);
    process.env.COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET = "c".repeat(64);
    assert.equal(decryptCollectionDiagnostics(v2), null);
    process.env.COLLECTION_DIAGNOSTICS_PREVIOUS_V2_KEYS = JSON.stringify([sha("novelideas:collection-diagnostics:v2:" + "b".repeat(64)).toString("base64")]);
    assert.deepEqual(decryptCollectionDiagnostics(v2), report);
    delete process.env.NOVELIDEAS_SEPARATED_CREDENTIALS;
    assert.deepEqual(decryptCollectionDiagnostics(v2), report);
    assert.deepEqual(decryptCollectionDiagnostics(v1), report);
    assert.equal(encryptCollectionDiagnostics(report).schemaVersion, "encrypted_collection_diagnostics_v1");
    process.env.VERCEL = "1"; process.env.VERCEL_ENV = "preview";
    assert.equal(encryptCollectionDiagnostics(report).schemaVersion, "encrypted_collection_diagnostics_v2");
    const token = Buffer.from(JSON.stringify({ version: 2, libraryId: "synthetic-library", expiresAt: Date.now() - 1 })).toString("base64url");
    const expired = auth.ADMIN_SESSION_COOKIE_NAME + "=" + token + "." + createHmac("sha256", process.env.ADMIN_SESSION_SECRET).update(token).digest("base64url");
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: expired } }, "synthetic-library"), false);
    auth.issueAdminSession({ setHeader: (_, value) => { cookie = value.split(";")[0]; } }, "synthetic-library");
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie } }, "synthetic-library"), true);
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie } }, "another-library"), false);
  } finally {
    restore(previous);
  }
});

test("retained decrypt-only keys cannot authorize legacy sessions, including a previously explicit admin secret", () => {
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    restore(Object.fromEntries(keys.map(k => [k, undefined])));
    const oldAdmin = "synthetic-previous-explicit-admin-secret-" + "x".repeat(32);
    const newAdmin = "synthetic-independent-current-admin-secret-" + "y".repeat(32);
    const report = { synthetic: true };
    process.env.ADMIN_SESSION_SECRET = oldAdmin;
    const v1 = legacyEnvelope(report, oldAdmin);
    let oldCookie;
    auth.issueAdminSession({ setHeader: (_, value) => { oldCookie = value.split(";")[0]; } }, "synthetic-library");
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: oldCookie } }, "synthetic-library"), true);
    const decryptOnly = sha("novelideas:collection-diagnostics:" + oldAdmin).toString("base64");
    const mediaKey = sha("novelideas:media-mania:v1:" + oldAdmin).toString("base64");
    process.env.NOVELIDEAS_SEPARATED_CREDENTIALS = "1";
    process.env.COLLECTION_DIAGNOSTICS_LEGACY_KEYS = JSON.stringify([decryptOnly]);
    process.env.MEDIA_MANIA_EVIDENCE_LEGACY_KEYS = JSON.stringify([{
      keyId: sha("novelideas:media-mania:key:" + oldAdmin).toString("hex").slice(0, 16), key: mediaKey
    }]);
    for (const rejectedSecret of [oldAdmin, decryptOnly, mediaKey]) {
      process.env.ADMIN_SESSION_SECRET = rejectedSecret;
      assert.equal(auth.adminSessionSigningAvailable(), false);
      assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: oldCookie } }, "synthetic-library"), false);
      assert.deepEqual(decryptCollectionDiagnostics(v1), report);
    }
    process.env.ADMIN_SESSION_SECRET = newAdmin;
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: oldCookie } }, "synthetic-library"), false);
    const token = Buffer.from(JSON.stringify({ version: 2, libraryId: "synthetic-library", expiresAt: Date.now() + 60000 })).toString("base64url");
    for (const secret of [oldAdmin, decryptOnly, Buffer.from(decryptOnly, "base64"), mediaKey, Buffer.from(mediaKey, "base64")]) {
      const forged = auth.ADMIN_SESSION_COOKIE_NAME + "=" + token + "." + createHmac("sha256", secret).update(token).digest("base64url");
      assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: forged } }, "synthetic-library"), false);
    }
    let newCookie;
    auth.issueAdminSession({ setHeader: (_, value) => { newCookie = value.split(";")[0]; } }, "synthetic-library");
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: newCookie } }, "synthetic-library"), true);
    assert.equal(auth.hasAuthorizedAdminSession({ headers: { cookie: newCookie } }, "another-library"), false);
    assert.deepEqual(decryptCollectionDiagnostics(v1), report);
  } finally {
    restore(previous);
  }
});
