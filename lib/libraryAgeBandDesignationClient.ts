import { ADMIN_CONFIG_STORAGE_KEY_PREFIX } from "../constants/brandTheme";
import { libraryIdReadCandidates } from "./libraryIdMigration.js";
import { isDownloadedAdminRuntime } from "./adminSession";
import { loadSharedLibraryConfigWithDiagnostics } from "./librarySharing/client";
import { namedLibraryScope, readScopedLibraryAgeBandDesignation, type LibraryAgeBandDesignation } from "./libraryAgeBandDesignation";

/** A reachable hosted API is authoritative even on localhost. Only an explicitly
 * downloaded installation without that API may read its saved scoped settings. */
export async function loadLibraryAgeBandDesignation(scope: unknown): Promise<LibraryAgeBandDesignation> {
  const id = namedLibraryScope(scope);
  if (!id) return "general";
  try {
    const downloaded = isDownloadedAdminRuntime();
    if (!downloaded || window.location.protocol !== "file:") {
      const result = await loadSharedLibraryConfigWithDiagnostics(id, false);
      const d = result.diagnostics;
      if (d.requestReachedApiRoute) {
        return d.httpStatus === 200 && !d.appErrorCode && result.config
          ? readScopedLibraryAgeBandDesignation(result.config, id) : "general";
      }
      // A network failure or non-local host is not permission to trust a stale draft.
      // Static downloaded HTTP servers may return an HTML page or 404 instead of the API.
      if (!downloaded || !(d.httpStatus === 404 || (d.httpStatus === 200 && d.responseContentType?.includes("text/html")))) {
        return "general";
      }
    }
    if (downloaded) {
      for (const candidateId of libraryIdReadCandidates(id)) {
        const saved = window.localStorage.getItem(`${ADMIN_CONFIG_STORAGE_KEY_PREFIX}:${candidateId}`);
        if (saved !== null) return readScopedLibraryAgeBandDesignation(JSON.parse(saved), id);
      }
    }
    return "general";
  } catch {
    return "general";
  }
}
