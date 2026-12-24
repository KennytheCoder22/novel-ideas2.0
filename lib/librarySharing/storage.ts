import { withScopedLibraryAgeBandDesignation, namedLibraryScope } from "../libraryAgeBandDesignation";
import { requirePreviewBlobScope, requirePreviewBlobUrl } from "../blobStorageScope";
import { dedicatedSecret, derivedKey, parseDerivedKey, readBoundedKeyRing, separatedCredentialsRequired } from "../credentialSeparation";
/**
 * lib/librarySharing/storage.ts — Server-side shared library storage.
 *
 * Storage modes:
 *   vercel_blob       — Primary: Vercel Blob (requires BLOB_READ_WRITE_TOKEN).
 *                       Config and collection are PUT by the server.
 *   local_filesystem  — Local development only. Both config and collection are
 *                       written to disk under scripts/output/library-sharing/.
 *                       This mode is NOT suitable for Vercel serverless (read-
 *                       only filesystem after deployment).
 *
 * Admin PIN policy: admin.pin is stripped from every config before it is
 * written to any public storage backend.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { canonicalLibraryId, libraryIdReadCandidates, YVHS_LIBRARY_ID } from "../libraryIdMigration.js";
import { collectionContentChecksum } from "../localCollection/health";
import {
  rejectedRecordsPageChecksum,
  type LocalCollectionRejectedRecordsPage,
} from "../localCollection/rejectedRecords";

// ── Storage mode ──────────────────────────────────────────────────────────────

type StorageMode = "vercel_blob" | "local_filesystem";
type BlobReadStatus = "ok" | "not_found" | "non_ok_http" | "network_error" | "json_parse_failed" | "list_failed";
type SharedConfigErrorCode =
  | null
  | "config_not_found"
  | "blob_read_failed"
  | "malformed_json"
  | "invalid_config_schema";

type SafeBlobExceptionDetails = {
  exceptionName: string;
  exceptionCode: string;
  exceptionMessage: string;
};

class ConfigWriteStageError extends Error {
  readonly stage: "blob_write_failed" | "config_write_verification_probe_failed" | "config_write_verification_failed";
  readonly details: SafeBlobExceptionDetails | null;

  constructor(
    stage: "blob_write_failed" | "config_write_verification_probe_failed" | "config_write_verification_failed",
    details: SafeBlobExceptionDetails | null = null
  ) {
    super(stage);
    this.stage = stage;
    this.details = details;
  }
}

function readBlobReadWriteToken(): string {
  const raw = String(process.env.BLOB_READ_WRITE_TOKEN || "").replace(/\r?\n/g, "").trim();
  if (!raw) return "";
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function blobTokenMetadata(token: string): { tokenPresent: boolean; tokenFormatValid: boolean; tokenStoreId: string | null } {
  if (!token) return { tokenPresent: false, tokenFormatValid: false, tokenStoreId: null };
  const parts = token.split("_");
  if (parts[0] !== "vercel" || parts[1] !== "blob" || parts[2] !== "rw" || !parts[3]) {
    return { tokenPresent: true, tokenFormatValid: false, tokenStoreId: null };
  }
  return { tokenPresent: true, tokenFormatValid: true, tokenStoreId: parts[3] };
}

function safeBlobExceptionDetails(error: unknown): SafeBlobExceptionDetails {
  const err = error instanceof Error ? error : new Error(String(error || "unknown_blob_error"));
  const name = String((err as { name?: unknown }).name || "Error");
  const codeRaw = (err as { code?: unknown }).code;
  const code = typeof codeRaw === "string" && codeRaw ? codeRaw : "blob_unknown_error";
  const lower = String(err.message || "").toLowerCase();
  const redactedMessage = String(err.message || "")
    .replace(/vercel_blob_rw_[A-Za-z0-9_]+/g, "vercel_blob_rw_[redacted]")
    .replace(/https?:\/\/[^\s]+/g, "[url_redacted]")
    .slice(0, 240);
  if (lower.includes("no token")) {
    return { exceptionName: name, exceptionCode: "blob_token_missing", exceptionMessage: "Blob token missing." };
  }
  if (lower.includes("invalid token") || lower.includes("token is malformed")) {
    return { exceptionName: name, exceptionCode: "blob_token_invalid", exceptionMessage: "Blob token invalid." };
  }
  if (lower.includes("unauthorized") || lower.includes("not authorized")) {
    return { exceptionName: name, exceptionCode: "blob_unauthorized", exceptionMessage: "Blob token unauthorized." };
  }
  if (lower.includes("forbidden")) {
    return { exceptionName: name, exceptionCode: "blob_forbidden", exceptionMessage: "Blob access forbidden." };
  }
  if (lower.includes("network") || lower.includes("fetch")) {
    return { exceptionName: name, exceptionCode: "blob_network_error", exceptionMessage: "Blob network error." };
  }
  return {
    exceptionName: name,
    exceptionCode: code,
    exceptionMessage: redactedMessage || "Blob write failed.",
  };
}

function isPrivateStoreAccessError(error: unknown): boolean {
  const message = String(error instanceof Error ? error.message : error || "").toLowerCase();
  return message.includes("cannot use public access on a private store");
}

async function readBlobTextFromSdkGetResult(result: unknown): Promise<string | null> {
  if (!result || typeof result !== "object") return null;
  const candidate = result as Record<string, unknown>;
  const stream = candidate.stream ?? candidate.body;
  if (!stream) return null;
  try {
    return await new Response(stream as BodyInit).text();
  } catch {
    return null;
  }
}

function storageMode(): StorageMode {
  requirePreviewBlobScope();
  if (readBlobReadWriteToken()) return "vercel_blob";
  return "local_filesystem";
}

function normalizeLibraryIdExact(libraryId: string): string {
  return String(libraryId || "").trim();
}

function normalizeLibraryId(libraryId: string): string {
  return canonicalLibraryId(normalizeLibraryIdExact(libraryId));
}

function logConfigEvent(
  event: string,
  payload: Record<string, unknown>,
  correlationId?: string
): void {
  const base = correlationId ? { correlationId, ...payload } : payload;
  console.info(`[library-sharing][config][${event}]`, base);
}

function utf8ByteLength(value: string): number {
  try {
    return Buffer.byteLength(value, "utf8");
  } catch {
    return value.length;
  }
}

export function getSharedLibraryConfigStorageTrace(libraryId: string): {
  backend: StorageMode;
  libraryId: string;
  normalizedLibraryId: string;
  configBlobPath: string;
  configFilePath: string;
} {
  const id = normalizeLibraryId(libraryId);
  return getSharedLibraryConfigStorageTraceExact(id);
}

function getSharedLibraryConfigStorageTraceExact(libraryId: string): {
  backend: StorageMode;
  libraryId: string;
  normalizedLibraryId: string;
  configBlobPath: string;
  configFilePath: string;
} {
  const id = normalizeLibraryIdExact(libraryId);
  return {
    backend: storageMode(),
    libraryId,
    normalizedLibraryId: id,
    configBlobPath: configBlobPathname(id || "unknown"),
    configFilePath: filePath("config", id || "unknown"),
  };
}

function canonicalizeLibraryPayload(
  payload: Record<string, unknown>,
  requestedLibraryId: string,
): Record<string, unknown> {
  if (normalizeLibraryId(requestedLibraryId).toLowerCase() !== YVHS_LIBRARY_ID) return payload;
  const next = { ...payload };
  if (payload.library && typeof payload.library === "object" && !Array.isArray(payload.library)) {
    next.library = { ...(payload.library as Record<string, unknown>), id: YVHS_LIBRARY_ID };
  }
  if (payload.branding && typeof payload.branding === "object" && !Array.isArray(payload.branding)) {
    next.branding = { ...(payload.branding as Record<string, unknown>), libraryId: YVHS_LIBRARY_ID };
  }
  if (payload.metadata && typeof payload.metadata === "object" && !Array.isArray(payload.metadata) && namedLibraryScope((payload.metadata as Record<string, unknown>).libraryId) === YVHS_LIBRARY_ID) {
    next.metadata = { ...(payload.metadata as Record<string, unknown>), libraryId: YVHS_LIBRARY_ID };
  }
  if (payload.collectionVersion && typeof payload.collectionVersion === "object" && !Array.isArray(payload.collectionVersion) && namedLibraryScope((payload.collectionVersion as Record<string, unknown>).libraryId) === YVHS_LIBRARY_ID) {
    next.collectionVersion = { ...(payload.collectionVersion as Record<string, unknown>), libraryId: YVHS_LIBRARY_ID };
  }
  return next;
}

export type SharedLibraryConfigDiagnostics = {
  backend: StorageMode;
  libraryId: string;
  normalizedLibraryId: string;
  configPath: string;
  exists: boolean;
  readable: boolean;
  validJson: boolean;
  validConfig: boolean;
  updatedAt: string | null;
  blobReadStatus: BlobReadStatus | "n/a";
  errorCode: SharedConfigErrorCode;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Deterministic JSON serialization: object keys sorted recursively. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return Object.keys(val as object)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = (val as Record<string, unknown>)[k];
          return acc;
        }, {});
    }
    return val as unknown;
  });
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Strip admin.pin from a config before writing to any public storage.
 * pinEnabled flag is preserved so the feature state is visible to the admin
 * but the actual PIN is never in a public blob.
 */
export function sanitizeConfigForPublicStorage(config: Record<string, unknown>): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
  if (clone.admin && typeof clone.admin === "object" && !Array.isArray(clone.admin)) {
    delete (clone.admin as Record<string, unknown>).pin;
  }
  return clone;
}

// ── Vercel Blob helpers ───────────────────────────────────────────────────────

/**
 * Sanitize a library ID into a safe URL path segment.
 * Keeps only [a-z0-9-_] and truncates to 128 chars to avoid excessively long paths.
 */
function safePathSegment(id: string): string {
  return String(id || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 128) || "unknown";
}

/** Vercel Blob pathname for library config. */
function configBlobPathname(libraryId: string): string {
  return `libraries/${safePathSegment(libraryId)}/config.json`;
}

function adminVerifierBlobPathname(libraryId: string): string {
  return `libraries/${safePathSegment(libraryId)}/admin-verifier.json`;
}

/** Vercel Blob pathname for the collection pointer (small pointer to the actual collection blob). */
function collectionPtrBlobPathname(libraryId: string): string {
  return `libraries/${safePathSegment(libraryId)}/collection-ptr.json`;
}

function collectionPointerPrefix(libraryId: string): string {
  return `libraries/${safePathSegment(libraryId)}/collection-pointers/`;
}

/** Vercel Blob pathname for the collection artifact. */
export function collectionBlobPathname(libraryId: string): string {
  return `libraries/${safePathSegment(libraryId)}/collection.json`;
}

function collectionVersionBlobPathname(libraryId: string, artifactId: string): string {
  return `libraries/${safePathSegment(libraryId)}/collections/${safePathSegment(artifactId)}.json`;
}

function collectionDiagnosticsBlobPathname(libraryId: string, artifactId: string, offset: number): string {
  return `libraries/${safePathSegment(libraryId)}/private/collection-diagnostics/${safePathSegment(artifactId)}-${offset}.json`;
}

type EncryptedCollectionDiagnostics = {
  schemaVersion: "encrypted_collection_diagnostics_v1" | "encrypted_collection_diagnostics_v2";
  keyId?: string;
  iv: string;
  authTag: string;
  ciphertext: string;
};

function legacyCollectionDiagnosticsKey(): Buffer | null {
  const secret = String(process.env.ADMIN_SESSION_SECRET || readBlobReadWriteToken()).trim();
  return secret ? derivedKey("novelideas:collection-diagnostics:", secret) : null;
}

function collectionDiagnosticsKeyId(key: Buffer): string {
  return createHash("sha256").update("novelideas:collection-diagnostics:key:").update(key).digest("hex").slice(0, 16);
}

function currentCollectionDiagnosticsKey(): Buffer | null {
  const secret = dedicatedSecret("COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET");
  return secret ? derivedKey("novelideas:collection-diagnostics:v2:", secret) : null;
}

// Exported for synthetic compatibility tests; callers still validate report checksums.
export function encryptCollectionDiagnostics(report: LocalCollectionRejectedRecordsPage): EncryptedCollectionDiagnostics {
  const v2 = separatedCredentialsRequired();
  const key = v2 ? currentCollectionDiagnosticsKey() : legacyCollectionDiagnosticsKey();
  if (!key) throw new Error("missing_collection_diagnostics_encryption_secret");
  const schemaVersion = v2 ? "encrypted_collection_diagnostics_v2" : "encrypted_collection_diagnostics_v1";
  const keyId = v2 ? collectionDiagnosticsKeyId(key) : undefined;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (keyId) cipher.setAAD(Buffer.from(schemaVersion + ":" + keyId));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(report), "utf8"),
    cipher.final(),
  ]);
  return {
    schemaVersion,
    ...(keyId ? { keyId } : {}),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptCollectionDiagnostics(value: unknown): LocalCollectionRejectedRecordsPage | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const envelope = value as Record<string, unknown>;
  if (
    (envelope.schemaVersion !== "encrypted_collection_diagnostics_v1" &&
      envelope.schemaVersion !== "encrypted_collection_diagnostics_v2") ||
    typeof envelope.iv !== "string" ||
    typeof envelope.authTag !== "string" ||
    typeof envelope.ciphertext !== "string"
  ) {
    return null;
  }
  const v2 = envelope.schemaVersion === "encrypted_collection_diagnostics_v2";
  if (v2 && (typeof envelope.keyId !== "string" || !/^[a-f0-9]{16}$/.test(envelope.keyId))) return null;
  const explicit = readBoundedKeyRing(v2 ? "COLLECTION_DIAGNOSTICS_PREVIOUS_V2_KEYS" : "COLLECTION_DIAGNOSTICS_LEGACY_KEYS");
  const active = v2 ? currentCollectionDiagnosticsKey() : separatedCredentialsRequired() ? null : legacyCollectionDiagnosticsKey();
  const keys = [active, ...explicit.map(parseDerivedKey)].filter((key): key is Buffer => Boolean(key));
  for (const key of keys) {
    if (v2 && collectionDiagnosticsKeyId(key) !== envelope.keyId) continue;
    try {
      const iv = Buffer.from(envelope.iv, "base64");
      const tag = Buffer.from(envelope.authTag, "base64");
      if (iv.length !== 12 || tag.length !== 16) return null;
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      if (v2) decipher.setAAD(Buffer.from(envelope.schemaVersion + ":" + envelope.keyId));
      decipher.setAuthTag(tag);
      const json = Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf8");
      return JSON.parse(json) as LocalCollectionRejectedRecordsPage;
    } catch {
      // A legacy v1 envelope has no key ID. Try the remaining bounded keys.
    }
  }
  return null;
}

async function cleanupExpiredCollectionVersions(
  libraryId: string,
  activeUrl: string,
  previousActiveUrl: string | null,
  activeArtifactId: string,
): Promise<void> {
  const { del, list } = await import("../scopedBlob.js");
  const token = readBlobReadWriteToken();
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const prefix of [
    `libraries/${safePathSegment(libraryId)}/collections/`,
    collectionPointerPrefix(libraryId),
    `libraries/${safePathSegment(libraryId)}/private/collection-diagnostics/`,
  ]) {
    const blobs: Array<{ url: string; uploadedAt: Date }> = [];
    let cursor: string | undefined;
    do {
      const page = await list({
        prefix,
        limit: 1000,
        cursor,
        ...(token ? { token } : {}),
      });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    const newestPointerUrl = prefix === collectionPointerPrefix(libraryId)
      ? [...blobs].sort(
          (left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime(),
        )[0]?.url
      : null;
    const activeDiagnosticMarker = `/${safePathSegment(activeArtifactId)}-`;
    const previousDiagnosticMarker = previousActiveUrl
      ? `/${safePathSegment(previousActiveUrl.split("/").pop()?.replace(/\.json$/i, "") || "")}-`
      : "";
    const expiredUrls = blobs
      .filter((blob) =>
        blob.url !== activeUrl &&
        blob.url !== previousActiveUrl &&
        blob.url !== newestPointerUrl &&
        !blob.url.includes(activeDiagnosticMarker) &&
        (!previousDiagnosticMarker || !blob.url.includes(previousDiagnosticMarker)) &&
        new Date(blob.uploadedAt).getTime() < cutoff
      )
      .map((blob) => blob.url);
    if (expiredUrls.length) await del(expiredUrls, token ? { token } : undefined);
  }
}

/**
 * Derive the public Vercel Blob base URL from the BLOB_READ_WRITE_TOKEN.
 * Token format: vercel_blob_rw_{storeId}_{randomSuffix}
 * This is documented at https://vercel.com/docs/storage/vercel-blob/using-blob-sdk
 */
function blobStoreBaseUrl(): string | null {
  const token = readBlobReadWriteToken();
  // Expected format: vercel_blob_rw_{storeId}_{rest}
  const parts = token.split("_");
  if (parts[0] !== "vercel" || parts[1] !== "blob" || parts[2] !== "rw" || !parts[3]) return null;
  return `https://${parts[3]}.public.blob.vercel-storage.com`;
}

/**
 * Fetch JSON by pathname. A miss on one store access mode does not prove absence
 * on the other. Private credential records must never fall back to public reads.
 */
type BlobJsonReadOptions = { privateOnly?: boolean; fresh?: boolean };
async function readBlobJsonDetailed(pathname: string, options: BlobJsonReadOptions = {}): Promise<{
  status: BlobReadStatus;
  exists: boolean;
  readable: boolean;
  validJson: boolean;
  data: unknown | null;
}> {
  const { get } = await import("../scopedBlob.js");
  const token = readBlobReadWriteToken();
  const attempts: Array<{ access: "public" | "private"; authMode: string; token?: string }> = [];
  const accessModes: Array<"public" | "private"> = options.privateOnly ? ["private"] : ["public", "private"];
  if (token) {
    for (const access of accessModes) attempts.push({ access, authMode: "explicit_blob_read_write_token", token });
  }
  for (const access of accessModes) attempts.push({ access, authMode: "sdk_default_token_resolution" });

  let sawPrivateAccessError = false;
  let sawFailure = false;
  const missingAccessModes = new Set<"public" | "private">();
  let sawNotFound = false;
  for (const attempt of attempts) {
    if (missingAccessModes.has(attempt.access)) continue;
    try {
      const result = await get(pathname, {
        access: attempt.access,
        ...(options.fresh && attempt.access === "private" ? { useCache: false } : {}),
        ...(attempt.token ? { token: attempt.token } : {}),
      });
      if (!result) {
        sawNotFound = true;
        missingAccessModes.add(attempt.access);
        continue;
      }
      const text = await readBlobTextFromSdkGetResult(result);
      if (text == null) {
        return { status: "non_ok_http", exists: true, readable: false, validJson: false, data: null };
      }
      try {
        const parsed = JSON.parse(text);
        return { status: "ok", exists: true, readable: true, validJson: true, data: parsed };
      } catch {
        return { status: "json_parse_failed", exists: true, readable: true, validJson: false, data: null };
      }
    } catch (error) {
      sawFailure = true;
      if (isPrivateStoreAccessError(error)) {
        sawPrivateAccessError = true;
      }
      console.warn("[library-sharing][blob][get] attempt_failed", {
        pathname,
        authMode: attempt.authMode,
        access: attempt.access,
        ...safeBlobExceptionDetails(error),
      });
      continue;
    }
  }

  if (sawNotFound) {
    return { status: "not_found", exists: false, readable: false, validJson: false, data: null };
  }
  if (sawPrivateAccessError) {
    return { status: "non_ok_http", exists: false, readable: false, validJson: false, data: null };
  }
  if (sawFailure) {
    return { status: "list_failed", exists: false, readable: false, validJson: false, data: null };
  }
  return { status: "not_found", exists: false, readable: false, validJson: false, data: null };
}

async function loadBlobJson(pathname: string, options: BlobJsonReadOptions = {}): Promise<unknown | null> {
  const result = await readBlobJsonDetailed(pathname, options);
  return result.validJson ? result.data : null;
}

/** Write a JSON value to a Vercel Blob pathname (server-side). */
async function putBlobJson(
  pathname: string,
  value: unknown,
  options?: { allowOverwrite?: boolean }
): Promise<{ url: string; authMode: string }> {
  const { put } = await import("../scopedBlob.js");
  const payload = JSON.stringify(value);
  const token = readBlobReadWriteToken();
  const runAttempt = async (
    authMode: string,
    access: "public" | "private",
    opts?: { token?: string }
  ): Promise<{ url: string; authMode: string }> => {
    const blob = await put(pathname, payload, {
      access,
      addRandomSuffix: false,
      ...(options?.allowOverwrite ? { allowOverwrite: true } : {}),
      contentType: "application/json",
      ...(opts?.token ? { token: opts.token } : {}),
    });
    return { url: blob.url, authMode: `${authMode}:${access}` };
  };

  if (token) {
    try {
      return await runAttempt("explicit_blob_read_write_token", "public", { token });
    } catch (firstError) {
      console.warn("[library-sharing][blob][put] explicit_token_failed", {
        pathname,
        authMode: "explicit_blob_read_write_token",
        access: "public",
        ...safeBlobExceptionDetails(firstError),
      });
      if (isPrivateStoreAccessError(firstError)) {
        return runAttempt("explicit_blob_read_write_token", "private", { token });
      }

    }
  }

  try {
    return await runAttempt("sdk_default_token_resolution", "public");
  } catch (error) {
    console.warn("[library-sharing][blob][put] default_auth_failed", {
      pathname,
      authMode: "sdk_default_token_resolution",
      access: "public",
      ...safeBlobExceptionDetails(error),
    });
    if (isPrivateStoreAccessError(error)) {
      return runAttempt("sdk_default_token_resolution", "private");
    }

    throw error;
  }
}

async function putPrivateBlobJson(
  pathname: string,
  value: unknown,
  allowOverwrite: boolean = true,
): Promise<void> {
  const { put } = await import("../scopedBlob.js");
  const token = readBlobReadWriteToken();
  await put(pathname, JSON.stringify(value), {
    access: "private",
    addRandomSuffix: false,
    ...(allowOverwrite ? { allowOverwrite: true } : {}),
    contentType: "application/json",
    ...(token ? { token } : {}),
  });
}

// ── Vercel Blob: config ───────────────────────────────────────────────────────

async function saveBlobConfig(libraryId: string, payload: Record<string, unknown>): Promise<{
  blobUrl: string;
  blobPath: string;
  wrappedPayloadUtf8Bytes: number;
  authMode: string;
}> {
  const sanitized = sanitizeConfigForPublicStorage(payload);
  const blobPath = configBlobPathname(libraryId);
  const wrappedPayload = {
    schemaVersion: "library_config_v1",
    libraryId,
    updatedAt: new Date().toISOString(),
    contentHash: sha256(stableStringify(sanitized)),
    config: sanitized,
  };
  const write = await putBlobJson(blobPath, wrappedPayload, { allowOverwrite: true });
  return {
    blobUrl: write.url,
    blobPath,
    wrappedPayloadUtf8Bytes: utf8ByteLength(JSON.stringify(wrappedPayload)),
    authMode: write.authMode,
  };
}

async function loadBlobConfig(libraryId: string): Promise<Record<string, unknown> | null> {
  const data = await loadBlobJson(configBlobPathname(libraryId), { fresh: true });
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const wrapper = data as Record<string, unknown>;
  if (!wrapper.config || typeof wrapper.config !== "object" || Array.isArray(wrapper.config)) return null;
  return wrapper.config as Record<string, unknown>;
}

function validateConfigEnvelope(data: unknown): {
  validConfig: boolean;
  config: Record<string, unknown> | null;
  updatedAt: string | null;
  errorCode: SharedConfigErrorCode;
} {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { validConfig: false, config: null, updatedAt: null, errorCode: "invalid_config_schema" };
  }
  const wrapper = data as Record<string, unknown>;
  const updatedAt = typeof wrapper.updatedAt === "string" ? wrapper.updatedAt : null;
  if (!wrapper.config || typeof wrapper.config !== "object" || Array.isArray(wrapper.config)) {
    return { validConfig: false, config: null, updatedAt, errorCode: "invalid_config_schema" };
  }
  return {
    validConfig: true,
    config: wrapper.config as Record<string, unknown>,
    updatedAt,
    errorCode: null,
  };
}

// ── Vercel Blob: collection pointer ──────────────────────────────────────────

/** Store a pointer to the collection blob URL. */
async function saveBlobCollectionPtr(libraryId: string, blobUrl: string): Promise<void> {
  requirePreviewBlobUrl(blobUrl);
  const pointerPath = `${collectionPointerPrefix(libraryId)}${Date.now()}-${randomUUID()}.json`;
  await putBlobJson(pointerPath, {
    schemaVersion: "collection_ptr_v1",
    libraryId,
    blobUrl,
    updatedAt: new Date().toISOString(),
  });
}

async function loadBlobCollectionUrl(libraryId: string): Promise<string | null> {
  try {
    const { list } = await import("../scopedBlob.js");
    const token = readBlobReadWriteToken();
    const pointerBlobs: Array<{ url: string; uploadedAt: Date }> = [];
    let cursor: string | undefined;
    do {
      const pointers = await list({
        prefix: collectionPointerPrefix(libraryId),
        limit: 1000,
        cursor,
        ...(token ? { token } : {}),
      });
      pointerBlobs.push(...pointers.blobs);
      cursor = pointers.hasMore ? pointers.cursor : undefined;
    } while (cursor);
    const newestFirst = pointerBlobs.sort(
      (left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime(),
    );
    for (const pointerBlob of newestFirst) {
      const pointer = await loadBlobJson(pointerBlob.url);
      if (pointer && typeof pointer === "object" && !Array.isArray(pointer)) {
        const blobUrl = (pointer as Record<string, unknown>).blobUrl;
        if (typeof blobUrl === "string" && blobUrl) return blobUrl;
      }
    }
  } catch (error) {
    console.warn("[library-sharing][collection][immutable_pointer_lookup_failed]", {
      libraryId,
      ...safeBlobExceptionDetails(error),
    });
  }

  // Backward compatibility for collections published before immutable pointers.
  const data = await loadBlobJson(collectionPtrBlobPathname(libraryId));
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const ptr = data as Record<string, unknown>;
    if (typeof ptr.blobUrl === "string" && ptr.blobUrl) return ptr.blobUrl;
  }

  // A collection write can succeed before its small pointer write does. Recover the
  // deterministic collection blob directly instead of reporting an empty collection.
  try {
    const { head } = await import("../scopedBlob.js");
    const token = readBlobReadWriteToken();
    const blob = await head(collectionBlobPathname(libraryId), token ? { token } : undefined);
    if (!blob?.url) return null;
    try {
      await saveBlobCollectionPtr(libraryId, blob.url);
    } catch (error) {
      console.warn("[library-sharing][collection][pointer_repair_failed]", {
        libraryId,
        ...safeBlobExceptionDetails(error),
      });
    }
    return blob.url;
  } catch (error) {
    console.warn("[library-sharing][collection][deterministic_blob_lookup_failed]", {
      libraryId,
      ...safeBlobExceptionDetails(error),
    });
    return null;
  }
}

// ── Local filesystem fallback (local dev only) ────────────────────────────────

function fileRoot(): string {
  return resolve(process.cwd(), "scripts", "output", "library-sharing");
}

function ensureDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

function safeLibraryFileName(libraryId: string): string {
  return encodeURIComponent(String(libraryId || "").trim());
}

function writeJson(path: string, value: unknown): void {
  ensureDir(dirname(path));
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function writeJsonAtomic(path: string, value: unknown): void {
  ensureDir(dirname(path));
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryPath, JSON.stringify(value, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    renameSync(temporaryPath, path);
  } finally {
    if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
  }
}

function readJson<T>(path: string): T | null {
  try {
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

function filePath(kind: "config" | "collection" | "admin-verifier", libraryId: string): string {
  return resolve(
    fileRoot(),
    kind === "config" ? "configs" : kind === "collection" ? "collections" : "admin-verifiers",
    `${safeLibraryFileName(libraryId)}.json`
  );
}

export type SharedLibraryAdminVerifier = {
  version: 1;
  salt: string;
  hash: string;
};

export async function loadSharedLibraryAdminVerifier(libraryId: string): Promise<SharedLibraryAdminVerifier | null> {
  const id = normalizeLibraryId(libraryId);
  if (!id) return null;
  const raw = storageMode() === "vercel_blob"
    ? await loadBlobJson(adminVerifierBlobPathname(id), { privateOnly: true, fresh: true })
    : readJson<SharedLibraryAdminVerifier>(filePath("admin-verifier", id));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const verifier = raw as Record<string, unknown>;
  return verifier.version === 1 && typeof verifier.salt === "string" && typeof verifier.hash === "string"
    ? verifier as SharedLibraryAdminVerifier
    : null;
}

export async function saveSharedLibraryAdminVerifier(
  libraryId: string,
  verifier: SharedLibraryAdminVerifier,
): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("missing_library_id");
  if (storageMode() === "vercel_blob") {
    await putPrivateBlobJson(adminVerifierBlobPathname(id), verifier);
    return;
  }
  writeJson(filePath("admin-verifier", id), verifier);
}

export async function createSharedLibraryAdminVerifier(
  libraryId: string,
  verifier: SharedLibraryAdminVerifier,
): Promise<boolean> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("missing_library_id");
  if (storageMode() === "vercel_blob") {
    try {
      await putPrivateBlobJson(adminVerifierBlobPathname(id), verifier, false);
      return true;
    } catch (error) {
      if (await loadSharedLibraryAdminVerifier(id)) return false;
      throw error;
    }
  }
  const path = filePath("admin-verifier", id);
  ensureDir(dirname(path));
  try {
    writeFileSync(path, JSON.stringify(verifier, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "EEXIST") return false;
    throw error;
  }
}

export async function deleteSharedLibraryAdminVerifier(libraryId: string): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  if (!id) return;
  if (storageMode() === "vercel_blob") {
    const { del } = await import("../scopedBlob.js");
    const token = readBlobReadWriteToken();
    await del(adminVerifierBlobPathname(id), token ? { token } : undefined);
    return;
  }
  const path = filePath("admin-verifier", id);
  if (existsSync(path)) {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(path);
  }
}

async function saveFileAsset(
  kind: "config" | "collection",
  libraryId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const stored = kind === "config" ? sanitizeConfigForPublicStorage(payload) : payload;
  writeJsonAtomic(filePath(kind, libraryId), { libraryId, updatedAt: new Date().toISOString(), payload: stored });
}

function loadFileAsset(kind: "config" | "collection", libraryId: string): Record<string, unknown> | null {
  const value = readJson<{ payload?: Record<string, unknown> }>(filePath(kind, libraryId));
  if (!value || !value.payload || typeof value.payload !== "object" || Array.isArray(value.payload)) return null;
  return value.payload;
}

// ── Public API ────────────────────────────────────────────────────────────────

// ── Config ────────────────────────────────────────────────────────────────────

async function diagnoseSharedLibraryConfigExact(
  libraryId: string,
  correlationId?: string
): Promise<SharedLibraryConfigDiagnostics> {
  const trace = getSharedLibraryConfigStorageTraceExact(libraryId);
  const id = trace.normalizedLibraryId;
  if (!id) {
    return {
      backend: trace.backend,
      libraryId,
      normalizedLibraryId: "",
      configPath: trace.backend === "vercel_blob" ? trace.configBlobPath : trace.configFilePath,
      exists: false,
      readable: false,
      validJson: false,
      validConfig: false,
      updatedAt: null,
      blobReadStatus: trace.backend === "vercel_blob" ? "not_found" : "n/a",
      errorCode: "config_not_found",
    };
  }

  if (trace.backend === "vercel_blob") {
    const configPath = configBlobPathname(id);
    logConfigEvent("lookup_started", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    const blob = await readBlobJsonDetailed(configPath, { fresh: true });
    if (!blob.exists) {
      logConfigEvent("not_found", { backend: trace.backend, normalizedLibraryId: id, configPath, blobReadStatus: blob.status }, correlationId);
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: false,
        readable: false,
        validJson: false,
        validConfig: false,
        updatedAt: null,
        blobReadStatus: blob.status,
        errorCode: "config_not_found",
      };
    }
    if (!blob.readable) {
      logConfigEvent("read_failed", { backend: trace.backend, normalizedLibraryId: id, configPath, blobReadStatus: blob.status }, correlationId);
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: true,
        readable: false,
        validJson: false,
        validConfig: false,
        updatedAt: null,
        blobReadStatus: blob.status,
        errorCode: "blob_read_failed",
      };
    }
    if (!blob.validJson) {
      logConfigEvent("json_parse_failed", { backend: trace.backend, normalizedLibraryId: id, configPath, blobReadStatus: blob.status }, correlationId);
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: true,
        readable: true,
        validJson: false,
        validConfig: false,
        updatedAt: null,
        blobReadStatus: blob.status,
        errorCode: "malformed_json",
      };
    }
    const envelope = validateConfigEnvelope(blob.data);
    if (!envelope.validConfig) {
      logConfigEvent("validation_failed", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: true,
        readable: true,
        validJson: true,
        validConfig: false,
        updatedAt: envelope.updatedAt,
        blobReadStatus: blob.status,
        errorCode: envelope.errorCode,
      };
    }
    logConfigEvent("lookup_succeeded", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    return {
      backend: trace.backend,
      libraryId,
      normalizedLibraryId: id,
      configPath,
      exists: true,
      readable: true,
      validJson: true,
      validConfig: true,
      updatedAt: envelope.updatedAt,
      blobReadStatus: blob.status,
      errorCode: null,
    };
  }

  const configPath = filePath("config", id);
  logConfigEvent("lookup_started", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
  if (!existsSync(configPath)) {
    logConfigEvent("not_found", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    return {
      backend: trace.backend,
      libraryId,
      normalizedLibraryId: id,
      configPath,
      exists: false,
      readable: false,
      validJson: false,
      validConfig: false,
      updatedAt: null,
      blobReadStatus: "n/a",
      errorCode: "config_not_found",
    };
  }
  try {
    const raw = readFileSync(configPath, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      logConfigEvent("json_parse_failed", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: true,
        readable: true,
        validJson: false,
        validConfig: false,
        updatedAt: null,
        blobReadStatus: "n/a",
        errorCode: "malformed_json",
      };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        backend: trace.backend,
        libraryId,
        normalizedLibraryId: id,
        configPath,
        exists: true,
        readable: true,
        validJson: true,
        validConfig: false,
        updatedAt: null,
        blobReadStatus: "n/a",
        errorCode: "invalid_config_schema",
      };
    }
    const payload = parsed as Record<string, unknown>;
    const config = payload.payload;
    const validConfig = !!config && typeof config === "object" && !Array.isArray(config);
    if (!validConfig) {
      logConfigEvent("validation_failed", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    } else {
      logConfigEvent("lookup_succeeded", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    }
    return {
      backend: trace.backend,
      libraryId,
      normalizedLibraryId: id,
      configPath,
      exists: true,
      readable: true,
      validJson: true,
      validConfig,
      updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : null,
      blobReadStatus: "n/a",
      errorCode: validConfig ? null : "invalid_config_schema",
    };
  } catch {
    logConfigEvent("read_failed", { backend: trace.backend, normalizedLibraryId: id, configPath }, correlationId);
    return {
      backend: trace.backend,
      libraryId,
      normalizedLibraryId: id,
      configPath,
      exists: true,
      readable: false,
      validJson: false,
      validConfig: false,
      updatedAt: null,
      blobReadStatus: "n/a",
      errorCode: "blob_read_failed",
    };
  }
}

export async function diagnoseSharedLibraryConfig(
  libraryId: string,
  correlationId?: string
): Promise<SharedLibraryConfigDiagnostics> {
  const canonicalId = normalizeLibraryId(libraryId);
  let first: SharedLibraryConfigDiagnostics | null = null;
  for (const candidateId of libraryIdReadCandidates(canonicalId)) {
    const diagnostics = await diagnoseSharedLibraryConfigExact(candidateId, correlationId);
    first ??= diagnostics;
    if (diagnostics.validConfig && !diagnostics.errorCode) {
      return {
        ...diagnostics,
        libraryId,
        normalizedLibraryId: canonicalId,
      };
    }
    if (diagnostics.errorCode !== "config_not_found") return diagnostics;
  }
  return first ?? diagnoseSharedLibraryConfigExact(canonicalId, correlationId);
}

export async function saveSharedLibraryConfig(
  libraryId: string,
  payload: Record<string, unknown>,
  options?: { correlationId?: string }
): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("missing_library_id");
  const trace = getSharedLibraryConfigStorageTrace(id);
  const correlationId = options?.correlationId;
  const payloadUtf8Bytes = utf8ByteLength(JSON.stringify(payload));
  const token = readBlobReadWriteToken();
  const tokenMeta = blobTokenMetadata(token);
  logConfigEvent(
    "save_started",
    {
      ...trace,
      payloadUtf8Bytes,
      blobTokenSource: "BLOB_READ_WRITE_TOKEN",
      ...tokenMeta,
    },
    correlationId
  );
  try {
    if (trace.backend === "vercel_blob") {
      let write: { blobUrl: string; blobPath: string; wrappedPayloadUtf8Bytes: number; authMode: string };
      try {
        write = await saveBlobConfig(id, canonicalizeLibraryPayload(withScopedLibraryAgeBandDesignation(payload, id), id));
      } catch (error) {
        const safe = safeBlobExceptionDetails(error);
        console.error(
          "[library-sharing][config][blob_write_failed]",
          { correlationId, ...trace, payloadUtf8Bytes, ...tokenMeta, ...safe },
          error
        );
        throw new ConfigWriteStageError("blob_write_failed", safe);
      }
      logConfigEvent(
        "blob_write_succeeded",
        {
          ...trace,
          payloadUtf8Bytes,
          wrappedPayloadUtf8Bytes: write.wrappedPayloadUtf8Bytes,
          blobPath: write.blobPath,
          blobUrl: write.blobUrl,
          authMode: write.authMode,
        },
        correlationId
      );
    } else {
      await saveFileAsset("config", id, canonicalizeLibraryPayload(withScopedLibraryAgeBandDesignation(payload, id), id));
      logConfigEvent("filesystem_write_succeeded", { ...trace, payloadUtf8Bytes }, correlationId);
    }
    let verification: SharedLibraryConfigDiagnostics;
    try {
      verification = await diagnoseSharedLibraryConfigExact(id, correlationId);
    } catch (error) {
      console.error(
        "[library-sharing][config][save_verification_probe_failed]",
        { correlationId, ...trace, payloadUtf8Bytes },
        error
      );
      throw new ConfigWriteStageError("config_write_verification_probe_failed");
    }
    logConfigEvent(
      "save_verification",
      {
        ...trace,
        payloadUtf8Bytes,
        exists: verification.exists,
        readable: verification.readable,
        validJson: verification.validJson,
        validConfig: verification.validConfig,
        errorCode: verification.errorCode,
      },
      correlationId
    );
    if (!verification.exists || !verification.readable || !verification.validJson || !verification.validConfig) {
      throw new ConfigWriteStageError("config_write_verification_failed");
    } else {
      logConfigEvent("save_succeeded", trace, correlationId);
    }
  } catch (error) {
    console.error("[library-sharing][config][save_failed]", { correlationId, ...trace }, error);
    throw error;
  }
}

export async function loadSharedLibraryConfigPayload(
  libraryId: string,
  options?: { correlationId?: string }
): Promise<Record<string, unknown> | null> {
  const id = normalizeLibraryId(libraryId);
  if (!id) return null;
  const correlationId = options?.correlationId;
  try {
    for (const candidateId of libraryIdReadCandidates(id)) {
      const diagnostics = await diagnoseSharedLibraryConfigExact(candidateId, correlationId);
      if (!diagnostics.validConfig || diagnostics.errorCode) {
        if (diagnostics.errorCode === "config_not_found") continue;
        return null;
      }
      const payload = diagnostics.backend === "vercel_blob"
        ? await loadBlobConfig(candidateId)
        : loadFileAsset("config", candidateId);
      if (payload) return canonicalizeLibraryPayload(withScopedLibraryAgeBandDesignation(payload, id), id);
    }
    return null;
  } catch (error) {
    const trace = getSharedLibraryConfigStorageTrace(id);
    console.error("[library-sharing][config][load_failed]", { correlationId, ...trace }, error);
    throw error;
  }
}

/**
 * Administrative authorization must distinguish a confirmed missing config
 * (new library) from a config that cannot be read or validated.
 * Do not use the patron-facing nullable loader for this decision.
 */
export async function loadSharedLibraryConfigForAuthorization(
  libraryId: string,
): Promise<Record<string, unknown> | null> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("library_config_unavailable");
  const mode = storageMode();
  if (mode === "local_filesystem" && process.env.VERCEL === "1") {
    throw new Error("library_config_unavailable");
  }
  for (const candidateId of libraryIdReadCandidates(id)) {
    if (mode === "vercel_blob") {
      const pathname = configBlobPathname(candidateId);
      const blob = await readBlobJsonDetailed(pathname, { fresh: true });
      if (blob.validJson) {
        const envelope = validateConfigEnvelope(blob.data);
        if (!envelope.config || !envelope.validConfig) throw new Error("library_config_unavailable");
        return envelope.config;
      }
      if (blob.exists) throw new Error("library_config_unavailable");
      // A GET to an incompatible access endpoint may return 404; use the
      // authenticated metadata API to establish absence independently.
      // Only its explicit BlobNotFoundError permits new-library enrollment.
      const { head, BlobNotFoundError } = await import("../scopedBlob.js");
      const token = readBlobReadWriteToken();
      try {
        await head(pathname, token ? { token } : undefined);
      } catch (error) {
        if (error instanceof BlobNotFoundError) continue;
        throw new Error("library_config_unavailable");
      }
      throw new Error("library_config_unavailable");
    }

    let raw: string;
    try {
      raw = readFileSync(filePath("config", candidateId), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") continue;
      throw new Error("library_config_unavailable");
    }
    let stored: unknown;
    try {
      stored = JSON.parse(raw);
    } catch {
      throw new Error("library_config_unavailable");
    }
    const payload = stored && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as Record<string, unknown>).payload : null;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("library_config_unavailable");
    }
    return payload as Record<string, unknown>;
  }
  return null;
}

// ── Collection ────────────────────────────────────────────────────────────────

/**
 * Record the Vercel Blob URL of a collection blob.
 * No-op in local_filesystem mode (collection is written directly by
 * saveSharedLibraryCollection).
 */
export async function recordSharedLibraryCollectionUrl(
  libraryId: string,
  blobUrl: string
): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("missing_library_id");
  if (!blobUrl || typeof blobUrl !== "string") throw new Error("missing_blob_url");
  if (storageMode() === "vercel_blob") {
    await saveBlobCollectionPtr(id, blobUrl);
  }
  // local_filesystem: collection is stored inline; no pointer needed
}

/**
 * Load the collection for a library.
 * Returns { artifact, artifactUrl } — exactly one will be non-null:
 *   - vercel_blob mode: artifact=null, artifactUrl=<CDN URL for client to fetch>
 *   - local_filesystem mode: artifact=<inline data>, artifactUrl=null
 *
 * In blob mode we return the URL and let the client fetch directly from the CDN.
 */
export async function loadSharedLibraryCollectionResult(libraryId: string): Promise<{
  artifact: Record<string, unknown> | null;
  artifactUrl: string | null;
}> {
  const id = normalizeLibraryId(libraryId);
  if (!id) return { artifact: null, artifactUrl: null };

  if (storageMode() === "vercel_blob") {
    for (const candidateId of libraryIdReadCandidates(id)) {
      const artifactUrl = await loadBlobCollectionUrl(candidateId);
      if (artifactUrl) {
        requirePreviewBlobUrl(artifactUrl);
        return { artifact: null, artifactUrl };
      }
    }
    return { artifact: null, artifactUrl: null };
  }

  for (const candidateId of libraryIdReadCandidates(id)) {
    const artifact = loadFileAsset("collection", candidateId);
    if (artifact) return { artifact: canonicalizeLibraryPayload(artifact, id), artifactUrl: null };
  }
  return { artifact: null, artifactUrl: null };
}

/**
 * Convenience wrapper: returns inline artifact data, or fetches from blob URL
 * if the artifact is stored as a blob. May return null for very large blobs
 * that time out or if the blob is absent.
 *
 * Prefer loadSharedLibraryCollectionResult when you need the URL directly
 * (e.g. in the GET API endpoint to avoid proxying large payloads).
 */
export async function loadSharedLibraryCollectionPayload(
  libraryId: string
): Promise<Record<string, unknown> | null> {
  const result = await loadSharedLibraryCollectionResult(libraryId);
  if (result.artifact) return result.artifact;
  if (result.artifactUrl) {
    const data = await loadBlobJson(result.artifactUrl);
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return canonicalizeLibraryPayload(data as Record<string, unknown>, libraryId);
    }
  }
  return null;
}

export async function loadSharedLibraryCollectionRejectedRecordsPage(
  libraryId: string,
  artifactId: string,
  offset: number,
): Promise<LocalCollectionRejectedRecordsPage | null> {
  const id = normalizeLibraryId(libraryId);
  const safeArtifactId = safePathSegment(artifactId);
  if (!id || !artifactId || safeArtifactId !== artifactId.toLowerCase() || !Number.isInteger(offset) || offset < 0) return null;
  const raw = storageMode() === "vercel_blob"
    ? decryptCollectionDiagnostics(await loadBlobJson(collectionDiagnosticsBlobPathname(id, artifactId, offset)))
    : readJson<LocalCollectionRejectedRecordsPage>(
        resolve(fileRoot(), "collection-diagnostics", safePathSegment(id), `${safeArtifactId}-${offset}.json`),
      );
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const report = raw as LocalCollectionRejectedRecordsPage;
  const pageRecordCount = Array.isArray(report.records) ? report.records.length : -1;
  const pageFitsReport = Number.isInteger(report.rejectedCount) &&
    report.rejectedCount >= 0 &&
    ((report.rejectedCount === 0 && offset === 0 && pageRecordCount === 0) ||
      (offset < report.rejectedCount &&
        pageRecordCount > 0 &&
        offset + pageRecordCount <= report.rejectedCount));
  return report.schemaVersion === "local_collection_rejected_records_v1" &&
    normalizeLibraryId(report.libraryId).toLowerCase() === id.toLowerCase() &&
    report.artifactId === artifactId &&
    report.offset === offset &&
    Number.isInteger(report.duplicatesMerged) &&
    report.duplicatesMerged >= 0 &&
    Array.isArray(report.records) &&
    report.records.length <= 100 &&
    pageFitsReport &&
    rejectedRecordsPageChecksum({
      schemaVersion: report.schemaVersion,
      libraryId: report.libraryId,
      artifactId: report.artifactId,
      createdAt: report.createdAt,
      rejectedCount: report.rejectedCount,
      duplicatesMerged: report.duplicatesMerged,
      records: report.records,
      reportChecksum: report.reportChecksum,
      offset: report.offset,
    }) === report.pageChecksum
    ? report
    : null;
}

export async function saveSharedLibraryCollectionRejectedRecordsPage(
  libraryId: string,
  report: LocalCollectionRejectedRecordsPage,
): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  const pageRecordCount = Array.isArray(report.records) ? report.records.length : -1;
  const pageFitsReport = Number.isInteger(report.rejectedCount) &&
    report.rejectedCount >= 0 &&
    ((report.rejectedCount === 0 && report.offset === 0 && pageRecordCount === 0) ||
      (report.offset < report.rejectedCount &&
        pageRecordCount > 0 &&
        report.offset + pageRecordCount <= report.rejectedCount));
  if (
    !id ||
    report.schemaVersion !== "local_collection_rejected_records_v1" ||
    normalizeLibraryId(report.libraryId).toLowerCase() !== id.toLowerCase() ||
    !report.artifactId ||
    safePathSegment(report.artifactId) !== report.artifactId.toLowerCase() ||
    !Number.isInteger(report.rejectedCount) ||
    report.rejectedCount < 0 ||
    !Number.isInteger(report.duplicatesMerged) ||
    report.duplicatesMerged < 0 ||
    !Number.isInteger(report.offset) ||
    report.offset < 0 ||
    !Array.isArray(report.records) ||
    report.records.length > 100 ||
    !pageFitsReport ||
    rejectedRecordsPageChecksum({
      schemaVersion: report.schemaVersion,
      libraryId: report.libraryId,
      artifactId: report.artifactId,
      createdAt: report.createdAt,
      rejectedCount: report.rejectedCount,
      duplicatesMerged: report.duplicatesMerged,
      records: report.records,
      reportChecksum: report.reportChecksum,
      offset: report.offset,
    }) !== report.pageChecksum
  ) {
    throw new Error("invalid_collection_rejected_records_report");
  }
  if (storageMode() === "vercel_blob") {
    await putBlobJson(
      collectionDiagnosticsBlobPathname(id, report.artifactId, report.offset),
      encryptCollectionDiagnostics(report),
      { allowOverwrite: true },
    );
    return;
  }
  writeJsonAtomic(
    resolve(fileRoot(), "collection-diagnostics", safePathSegment(id), `${safePathSegment(report.artifactId)}-${report.offset}.json`),
    report,
  );
}

function cleanupExpiredFileCollectionDiagnostics(
  libraryId: string,
  protectedArtifactIds: string[],
): void {
  const directory = resolve(fileRoot(), "collection-diagnostics", safePathSegment(libraryId));
  if (!existsSync(directory)) return;
  const protectedPrefixes = protectedArtifactIds.filter(Boolean).map((id) => `${safePathSegment(id)}-`);
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const name of readdirSync(directory)) {
    if (protectedPrefixes.some((prefix) => name.startsWith(prefix)) || !name.endsWith(".json")) continue;
    const path = resolve(directory, name);
    if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
  }
}

/**
 * Server-side collection save.
 * In vercel_blob mode, writes the collection artifact to a deterministic blob
 * path and updates the collection pointer.
 */
export async function saveSharedLibraryCollection(
  libraryId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const id = normalizeLibraryId(libraryId);
  if (!id) throw new Error("missing_library_id");
  const canonicalInput = { ...canonicalizeLibraryPayload(payload, id) };
  delete canonicalInput.adminRejectedRecordsReport;
  const canonicalPayload = canonicalInput;
  const version = canonicalPayload.collectionVersion;
  const records = canonicalPayload.records;
  const isVersioned = version && typeof version === "object" && !Array.isArray(version) &&
    (version as Record<string, unknown>).schemaVersion === "local_collection_artifact_v2";
  if (version !== undefined && !isVersioned) throw new Error("invalid_collection_version_metadata");
  if (isVersioned) {
    const versionRecord = version as Record<string, unknown>;
    const artifactId = String(versionRecord.artifactId || "");
    const expectedChecksum = String(versionRecord.contentChecksum || "");
    const versionLibraryId = normalizeLibraryId(String(versionRecord.libraryId || "")).toLowerCase();
    const checksumLibraryId = id.toLowerCase();
    if (!artifactId || versionLibraryId !== checksumLibraryId || !Array.isArray(records)) {
      throw new Error("invalid_collection_version_metadata");
    }
    const actualChecksum = collectionContentChecksum({ libraryId: checksumLibraryId, records });
    if (actualChecksum !== expectedChecksum) throw new Error("collection_checksum_mismatch");

    if (storageMode() === "vercel_blob") {
      const previousActiveUrl = await loadBlobCollectionUrl(id);
      const versionPath = collectionVersionBlobPathname(id, artifactId);
      const write = await putBlobJson(versionPath, canonicalPayload, { allowOverwrite: true });
      let activationAttempted = false;
      try {
        const staged = await loadBlobJson(versionPath);
        if (!staged || typeof staged !== "object" || Array.isArray(staged)) {
          throw new Error("collection_staged_readback_failed");
        }
        const stagedRecord = staged as Record<string, unknown>;
        const stagedVersion = stagedRecord.collectionVersion as Record<string, unknown> | undefined;
        if (
          String(stagedVersion?.artifactId || "") !== artifactId ||
          collectionContentChecksum({ libraryId: checksumLibraryId, records: stagedRecord.records as unknown[] }) !== expectedChecksum
        ) {
          throw new Error("collection_staged_readback_mismatch");
        }
        activationAttempted = true;
        await saveBlobCollectionPtr(id, write.url);
      } catch (error) {
        if (!activationAttempted) {
          const { del } = await import("../scopedBlob.js");
          const token = readBlobReadWriteToken();
          await del(write.url, token ? { token } : undefined);
        }
        throw error;
      }
      try {
        await cleanupExpiredCollectionVersions(id, write.url, previousActiveUrl, artifactId);
      } catch (error) {
        console.warn("[library-sharing][collection][version_retention_cleanup_failed]", {
          libraryId: id,
          ...safeBlobExceptionDetails(error),
        });
      }
      return;
    }

    const stagePath = resolve(fileRoot(), "collection-staging", `${safePathSegment(id)}-${safePathSegment(artifactId)}.json`);
    const previous = loadFileAsset("collection", id);
    let activeChanged = false;
    try {
      writeJson(stagePath, canonicalPayload);
      const staged = readJson<Record<string, unknown>>(stagePath);
      if (
        !staged ||
        collectionContentChecksum({ libraryId: checksumLibraryId, records: staged.records as unknown[] }) !== expectedChecksum
      ) {
        throw new Error("collection_staged_readback_mismatch");
      }
      await saveFileAsset("collection", id, canonicalPayload);
      activeChanged = true;
      const active = loadFileAsset("collection", id);
      if (
        !active ||
        collectionContentChecksum({ libraryId: checksumLibraryId, records: active.records as unknown[] }) !== expectedChecksum
      ) {
        throw new Error("collection_active_readback_mismatch");
      }
      const previousVersion = previous?.collectionVersion as Record<string, unknown> | undefined;
      cleanupExpiredFileCollectionDiagnostics(id, [
        artifactId,
        String(previousVersion?.artifactId || ""),
      ]);
    } catch (error) {
      if (activeChanged) {
        const current = loadFileAsset("collection", id);
        const currentVersion = current?.collectionVersion as Record<string, unknown> | undefined;
        if (String(currentVersion?.artifactId || "") === artifactId && previous) {
          await saveFileAsset("collection", id, previous);
        } else if (String(currentVersion?.artifactId || "") === artifactId) {
          const activePath = filePath("collection", id);
          if (existsSync(activePath)) unlinkSync(activePath);
        }
      }
      throw error;
    } finally {
      if (existsSync(stagePath)) unlinkSync(stagePath);
    }
    return;
  }
  if (storageMode() === "vercel_blob") {
    const write = await putBlobJson(collectionBlobPathname(id), canonicalPayload);
    await saveBlobCollectionPtr(id, write.url);
    return;
  }
  await saveFileAsset("collection", id, canonicalPayload);
}
