import { createHash } from "node:crypto";
import { isHostedNonProduction } from "./blobStorageScope";

export function separatedCredentialsRequired(): boolean {
  return isHostedNonProduction() || process.env.NOVELIDEAS_SEPARATED_CREDENTIALS === "1";
}

type SecretName = "ADMIN_SESSION_SECRET" | "COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET" | "MEDIA_MANIA_EVIDENCE_SECRET";
const purposeNames: SecretName[] = ["ADMIN_SESSION_SECRET", "COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET", "MEDIA_MANIA_EVIDENCE_SECRET"];

/** Only activate independent secrets after compatibility has been verified. */
export function dedicatedSecret(name: SecretName): string {
  const value = String(process.env[name] || "").trim();
  if (!separatedCredentialsRequired()) return value;
  if (value.length < 32 || /[\r\n]/.test(value) || /^vercel_blob_rw_/i.test(value) ||
      value === String(process.env.BLOB_READ_WRITE_TOKEN || "").trim() ||
      purposeNames.some(other => other !== name && value === String(process.env[other] || "").trim()) ||
      value === String(process.env.ADMIN_PIN_RECOVERY_SECRET || "").trim()) {
    return "";
  }
  // A retained encryption key must never become a signing or write secret.
  // Also reject a reused historical secret when its derived key is retained.
  const legacyDiagnostics = readBoundedKeyRing("COLLECTION_DIAGNOSTICS_LEGACY_KEYS");
  const previousDiagnostics = readBoundedKeyRing("COLLECTION_DIAGNOSTICS_PREVIOUS_V2_KEYS");
  const legacyMedia = readBoundedKeyRing("MEDIA_MANIA_EVIDENCE_LEGACY_KEYS")
    .map(entry => entry && typeof entry === "object" ? (entry as Record<string, unknown>).key : null);
  if ([...legacyDiagnostics, ...previousDiagnostics, ...legacyMedia].includes(value) ||
      legacyDiagnostics.includes(derivedKey("novelideas:collection-diagnostics:", value).toString("base64")) ||
      previousDiagnostics.includes(derivedKey("novelideas:collection-diagnostics:v2:", value).toString("base64")) ||
      legacyMedia.includes(derivedKey("novelideas:media-mania:v1:", value).toString("base64"))) {
    return "";
  }
  return value;
}

export function derivedKey(domain: string, secret: string): Buffer {
  return createHash("sha256").update(domain + secret).digest();
}

/** Legacy encryption material must be derived keys, not live storage tokens. */
export function parseDerivedKey(value: unknown): Buffer | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value)) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 && key.toString("base64") === value ? key : null;
}

export function readBoundedKeyRing(name: string): unknown[] {
  const raw = process.env[name];
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > 8) return [];
    return parsed;
  } catch {
    return [];
  }
}
