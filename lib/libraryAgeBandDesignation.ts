import { canonicalLibraryId, YVHS_LIBRARY_ID } from "./libraryIdMigration.js";

export const LIBRARY_AGE_BAND_OPTIONS = [
  { value: "general", label: "General Collection — Standard age and content filtering" },
  { value: "kids", label: "K–2" },
  { value: "preteens", label: "Pre-Teens" },
  { value: "teens", label: "Teens" },
  { value: "adult", label: "Adults" },
] as const;
export type LibraryAgeBandDesignation = typeof LIBRARY_AGE_BAND_OPTIONS[number]["value"];

export function namedLibraryScope(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const id = canonicalLibraryId(value.trim().toLowerCase());
  return /^[a-z0-9_-]{1,64}$/.test(id) && id !== "default" ? id : undefined;
}
export function normalizeLibraryAgeBandDesignation(value: unknown): LibraryAgeBandDesignation {
  return LIBRARY_AGE_BAND_OPTIONS.find(option => option.value === value)?.value ?? "general";
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Migration is only for a positively identified existing YVHS configuration.
 * An explicit General choice or invalid value never inherits the legacy migration. */
export function readScopedLibraryAgeBandDesignation(config: unknown, scope: unknown): LibraryAgeBandDesignation {
  const id = namedLibraryScope(scope);
  if (!id) return "general";
  const root = object(config);
  const library = object(root.library);
  const branding = object(root.branding);
  const suppliedIds = [library.id, branding.libraryId].filter(value => value !== undefined && value !== null && value !== "");
  if (!suppliedIds.length || suppliedIds.some(value => namedLibraryScope(value) !== id)) return "general";
  if (!Object.prototype.hasOwnProperty.call(library, "ageBandDesignation") && id === YVHS_LIBRARY_ID) return "teens";
  return normalizeLibraryAgeBandDesignation(library.ageBandDesignation);
}
export function withScopedLibraryAgeBandDesignation(config: Record<string, unknown>, scope: unknown): Record<string, unknown> {
  return { ...config, library: { ...object(config.library), ageBandDesignation: readScopedLibraryAgeBandDesignation(config, scope) } };
}
