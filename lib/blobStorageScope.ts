/**
 * Server-side Blob environment boundary. Production is compatibility-only:
 * its existing storage configuration is not changed by this code. Hosted
 * non-production must explicitly identify a distinct, private preview store.
 * Store IDs are non-secret but credentials never appear in diagnostic errors.
 */
export function isHostedNonProduction(): boolean {
  const env = process.env.VERCEL_ENV;
  const target = process.env.VERCEL_TARGET_ENV;
  const hosted = process.env.VERCEL === "1" || Boolean(env || target);
  return hosted && !(env === "production" && (!target || target === "production"));
}

/** No separate preview Postgres database has been approved. */
export function rejectHostedPreviewPostgres(): void {
  if (isHostedNonProduction()) throw new Error("preview_postgres_not_configured");
}

function normalizedStoreId(value: unknown): string {
  const id = String(value ?? "").trim().replace(/^store_/i, "");
  return /^[A-Za-z0-9]+$/.test(id) ? id.toLowerCase() : "";
}

function normalizedToken(value: unknown): string {
  const token = String(value ?? "").replace(/\r?\n/g, "").trim();
  if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
    return token.slice(1, -1).trim();
  }
  return token;
}

/** Collection pointers are returned to browsers, so they must be verified URLs,
 * not merely relative SDK pathnames. Never expose an unchecked cross-store URL. */
export function requirePreviewBlobUrl(url: string): void {
  if (!isHostedNonProduction()) return;
  if (!/^https:\/\//i.test(url) || url !== url.trim() || /[\\\u0000-\u0020]/.test(url)) {
    throw new Error("preview_blob_scope_unverified");
  }
  requirePreviewBlobScope(undefined, [url]);
}

function tokenStoreId(token: string): string {
  const match = /^vercel_blob_rw_([A-Za-z0-9]+)_[A-Za-z0-9_-]+$/.exec(token);
  return match ? normalizedStoreId(match[1]) : "";
}

/** Returns the validated explicit preview credential, never a production fallback. */
export function requirePreviewBlobScope(explicitToken?: string, targets: readonly string[] = []): string | undefined {
  if (!isHostedNonProduction()) return undefined;
  const productionId = normalizedStoreId(process.env.NOVELIDEAS_PRODUCTION_BLOB_STORE_ID);
  const previewId = normalizedStoreId(process.env.NOVELIDEAS_PREVIEW_BLOB_STORE_ID);
  const configuredId = normalizedStoreId(process.env.BLOB_STORE_ID);
  const token = normalizedToken(process.env.BLOB_READ_WRITE_TOKEN);
  if (!productionId || !previewId || productionId === previewId || configuredId !== previewId ||
      tokenStoreId(token) !== previewId ||
      process.env.VERCEL_BLOB_API_URL || process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL ||
      process.env.VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API || process.env.NEXT_PUBLIC_VERCEL_BLOB_PROXY_THROUGH_ALTERNATIVE_API ||
      (explicitToken !== undefined && normalizedToken(explicitToken) !== token)) {
    throw new Error("preview_blob_scope_unverified");
  }
  // Reject cross-store URLs as well as credentials. SDK pathname arguments
  // remain relative to the independently verified preview store.
  for (const rawTarget of targets) {
    const target = rawTarget.trim();
    if (target.includes("\\") || /[\u0000-\u0020]/.test(target)) {
      // Whitespace in URLs and backslashes can be normalized by URL parsers.
      // Relative Blob paths may contain spaces; only reject URL-like paths.
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || /^[\/\\]{2}/.test(target)) {
        throw new Error("preview_blob_scope_unverified");
      }
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith("//")) continue;
    try {
      const url = new URL(target);
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          url.hostname !== `${previewId}.private.blob.vercel-storage.com`) {
        throw new Error();
      }
    } catch {
      throw new Error("preview_blob_scope_unverified");
    }
  }
  return token;
}
