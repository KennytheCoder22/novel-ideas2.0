# Credential separation and production rotation runbook

This change is preparation, not a credential change. Do not execute any
configuration, deployment, rotation, old-preview retirement, or production
data operation without explicit owner approval for that stage. Keep automatic
deployments disabled until separately approved.

## Preconditions

* Confirm the existing private Production Blob store is Production-only, and
  the separate private Preview store is Preview-only. Confirm the store
  identities, connection scopes and credential validity through metadata;
  never print or retrieve credential values unnecessarily. Record the current
  production release, inventory and security configuration.
* Preview uses its own BLOB_READ_WRITE_TOKEN, BLOB_STORE_ID,
  NOVELIDEAS_PRODUCTION_BLOB_STORE_ID, NOVELIDEAS_PREVIEW_BLOB_STORE_ID,
  ADMIN_SESSION_SECRET, COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET,
  MEDIA_MANIA_EVIDENCE_SECRET and ADMIN_PIN_RECOVERY_SECRET. Do not copy
  Production secrets or encrypted production records into Preview. Hosted
  non-production fails closed on missing/mismatched store identity, URL or
  explicit credential; no production Postgres fallback is approved.
* Validate authorization and authenticated configuration reads, library isolation,
  collection persistence/diagnostics, Media Mania evidence, recommendation and
  age-band regressions, TypeScript, and a local production build. Test old/new
  encrypted synthetic fixtures and wrong-key, tampering, missing-key and obsolete
  cookie rejection. A local SDK test is not a deployed cloud-runtime test.
  With separate permission, validate hosted Preview using synthetic data only.
* Preserve the historical preview deployment inventory. Existing deployments may
  retain earlier credentials; changed scopes affect subsequent deployments,
  not historical releases. Separately approve appropriate containment; don't
  probe old application endpoints or retire deployments as part of this PR.

## Preserve legacy decryption and migrate application credentials

1. Inventory the actual encrypted schemas/key IDs and effective historical
   secrets (including any earlier key versions), with separately approved
   private read-only validation and secure backup/recovery. Never log data,
   raw secrets or derived keys. Confirm representative ciphertext can be
   decrypted before any mutation. If an effective historical secret or backup
   is unavailable, stop and investigate rather than overwrite.
2. The old diagnostics v1 writer uses SHA-256 of
   `novelideas:collection-diagnostics:` plus the effective old admin/Blob
   secret (using the old writer's normalization). For Media Mania, the old
   evidence AES key is SHA-256 of `novelideas:media-mania:v1:` plus its
   effective normalized old evidence/admin/Blob secret; the legacy key ID
   is the first 16 lowercase hex digits of SHA-256 of
   `novelideas:media-mania:key:` plus that same secret. Consult the exact
   historic code, not a presumed secret precedence, for old versions.
   Derive only in a secure owner-authorized process with no stdout/logs,
   and protect derived keys like secrets; do not retain raw old tokens
   in new environment settings.
3. Hold decrypt-only keys in sensitive Production-only
   COLLECTION_DIAGNOSTICS_LEGACY_KEYS (JSON array of canonical base64
   32-byte keys) and MEDIA_MANIA_EVIDENCE_LEGACY_KEYS (JSON array of
   objects with keyId and canonical base64 key). Maximum eight entries
   per ring; missing/invalid entries cannot decrypt. Later diagnostic
   v2 rotations use COLLECTION_DIAGNOSTICS_PREVIOUS_V2_KEYS (same
   base64 format; v2 derivation domain is
   `novelideas:collection-diagnostics:v2:`). Media Mania retains the same
   encrypted envelope schema with an independent current key and key ID.
   Never populate any application signing secret with an old token, a
   retained encryption key, or a historical signing secret.
4. First deploy the reviewed compatibility code **with production separation
   inactive and existing credentials unchanged** (separate approval). This
   preserves v1 writes and existing authentication during validation.
   Do not pre-stage new secrets for an incompatible older writer. Verify
   storage and old-record readability; keep rollback release identified.
5. After explicit approval, install independent, high-entropy (at least
   32 random bytes, encoded) Production-only ADMIN_SESSION_SECRET,
   COLLECTION_DIAGNOSTICS_ENCRYPTION_SECRET and MEDIA_MANIA_EVIDENCE_SECRET,
   plus the verified decrypt-only key rings and
   NOVELIDEAS_SEPARATED_CREDENTIALS=1 for the next approved compatible
   deployment. Keep ADMIN_PIN_RECOVERY_SECRET unchanged and independent.
   Remove any obsolete raw MEDIA_MANIA_EVIDENCE_PREVIOUS_SECRETS only after
   verified derived-key retention and separate approval. Do not stage the
   activation switch or individual secrets for the old live code.
6. Verify independent login and re-login, previous cookie rejection, same-
   library/cross-library authorization, current private storage, existing
   ciphertext and new encrypted writes. Check YVHS Teen designation,
   authorization and ordinary patron/recommendation flows. Require explicit
   approval for any production synthetic write; otherwise use read-only
   verification and isolated synthetic writes. Record results without data
   or credentials. New sessions use the independent signing secret only;
   decryption rings are not authentication or signing fallbacks.

## Blob transport rotation (separate approval)

Do not rotate until the compatible release is running with separation active,
legacy data is readable and recovery is verified. The present SDK transport
still uses a static token. Confirm scope, external users, maintenance window,
ownership, exact store, and provider-supported overlap/expiration from the
actual production configuration. Stop if safe rotation semantics are unclear.

* If Vercel supports a bounded overlap for the current store, use the shortest
  practical window, with explicit approval. Rotate the transport token only;
  do not create/replace/delete the store or change app encryption/signing keys.
  Verify the new scoped value and manually deploy the vetted compatible release
  with the replacement token. Validate storage, existing data/decryption,
  authentication and recommendation flows before the old token expires.
* Verify old credential denial with a separately approved minimal
  authentication-only check (no old-preview endpoint and no object contents).
  Do not restore the obsolete token as normal rollback: that can reopen access
  from historical previews. If safe overlap is unavailable, pause for an agreed
  maintenance window or an independently reviewed OIDC migration.
* OIDC is a future separate transport implementation, not a configuration-only
  switch: existing readiness and SDK calls use explicit static tokens. Test
  all Blob consumers, no static fallback and wrong-store denial before
  revoking any static credential.

## Rollback, recovery and completion

Before activation, a previous compatible configuration can be used only if
no independent-format writes have occurred and the owner authorizes rollback.
After activation, retain the compatible reader/writer and current/legacy
key rings; do **not** disable separation or roll back to the pre-compatibility
runtime, which cannot reliably decrypt the new data. Restore from protected,
verified backups and decrypt-only keys if necessary, not obsolete signing or
transport credentials. Stop on any storage, authorization or decryption failure.

Record the final verified release/store identities, scopes, old token denial,
legacy and new record readability, production data integrity, age and library
isolation, normal operation and automatic-deployment lock. Monitor for errors
within the agreed window. Review and separately authorize containment of
historic previews and remaining shared external-provider credentials. No
deployment deletion, credential rotation or production data change is implied
by merging this PR.
