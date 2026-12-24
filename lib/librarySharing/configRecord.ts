/** Validate an object received from persisted or hosted configuration data. */
export function configRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export type LibraryIdentityConfig = Record<string, unknown> & {
  library: Record<string, unknown>;
  branding: Record<string, unknown>;
};

/** Normalize only the identity sections that the settings UI needs to edit. */
export function withLibraryIdentitySections(value: unknown): LibraryIdentityConfig {
  const config = configRecord(value);
  return {
    ...config,
    library: configRecord(config.library),
    branding: configRecord(config.branding),
  };
}
