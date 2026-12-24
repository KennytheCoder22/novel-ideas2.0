import { LIBRARY_AGE_BAND_OPTIONS, namedLibraryScope, readScopedLibraryAgeBandDesignation } from "../lib/libraryAgeBandDesignation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Switch,
  Image,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import configFile from "../NovelIdeas.json";
import { configRecord, withLibraryIdentitySections } from "../lib/librarySharing/configRecord";
import { COLLECTION_OPPORTUNITIES_DESCRIPTION } from "../constants/deploymentCapabilities";
import { importLocalCollectionCsv, importLocalCollectionMarc } from "../lib/localCollection";
import {
  buildRecommendationArtifact,
  loadLocalCollectionRecommendationArtifact,
  measureSharedLocalCollectionPublishBytes,
  persistLocalCollectionRecommendationArtifact,
  publishAndVerifySharedLocalCollectionRecommendationArtifact,
  readLocalCollectionAcceptedCountFromLocalStorage,
} from "../lib/localCollection/storage";
import type { LocalCollectionHealth, LocalCollectionVersionMetadata } from "../lib/localCollection/types";
import {
  rejectedRecordsReportToCsv,
  type LocalCollectionRejectedRecordsReport,
} from "../lib/localCollection/rejectedRecords";
import {
  loadSharedLibraryCollection,
  loadSharedLibraryCollectionRejectedRecords,
  loadSharedLibraryConfigWithDiagnostics,
  saveSharedLibraryConfigWithDiagnostics,
  type SharedLibraryConfigSaveDiagnostics,
} from "../lib/librarySharing/client";
import {
  adminConfigStorageKeyForScope,
  ADMIN_CONFIG_DEFAULT_SCOPE,
  ADMIN_CONFIG_STORAGE_KEY_PREFIX,
  ADMIN_CONFIG_CHANGED_EVENT,
  applyWebHighlightColor,
  autoChooseFontColor,
  highlightKeyToHex,
  hexToHighlightKey,
  hexToMainKey,
  isValidHex,
  mainKeyToHex,
  type HighlightKey,
  type ThemeKey,
  type TitleTextKey,
} from "../constants/brandTheme";
import { PatronColorPickerField } from "../components/PatronColorPickerField";
import { ThemePreviewPanel } from "../components/admin/ThemePreviewPanel";
import { CollapsibleSection } from "../components/admin/CollapsibleSection";
import { LibrarianSetupGuideModal } from "../components/admin/LibrarianSetupGuideModal";
import {
  activateLocalAdminSession,
  getHostedAdminAuthorization,
  isDownloadedAdminRuntime,
  isLocalAdminSessionActive,
  reenrollHostedAdminPin,
  verifyHostedAdminPin,
} from "../lib/adminSession";
import { getRuntimeLibraryId, getRuntimeLibraryName } from "../constants/runtimeConfig";
import {
  isPreviewAcceptanceHarnessEnabled,
  PREVIEW_ACCEPTANCE_PIN,
  PREVIEW_ACCEPTANCE_QUERY_PARAM,
  readPreviewAcceptanceDashboardModeFromDocument,
  setPreviewAcceptanceHarnessEnabled,
  type PreviewAcceptanceDashboardMode,
  writePreviewAcceptanceDashboardModeCookie,
} from "../lib/previewAcceptanceHarness";
import {
  MIN_NEW_LIBRARY_ID_LENGTH,
  normalizeHostedLibraryId,
  readAdminLibraries,
  rememberAdminLibrary,
  validateLibraryIdForSave,
  type SavedLibrary,
} from "../lib/savedLibraries";
import { libraryIdReadCandidates } from "../lib/libraryIdMigration.js";

// ---------------------------------------------------------------------------
// Constants & flags
// ---------------------------------------------------------------------------

const SHOW_ADULT_KITSU_DEBUG_CONTROLS =
  String(
    (globalThis as any)?.__NOVEL_IDEAS_SHOW_ADULT_KITSU_DEBUG_CONTROLS__ ||
      (typeof process !== "undefined" ? (process as any)?.env?.EXPO_PUBLIC_SHOW_ADULT_KITSU_DEBUG_CONTROLS : "") ||
      ""
  ).toLowerCase() === "true";

const DEFAULT_MAIN_COLOR = "#0b1e33";
const DEFAULT_HIGHLIGHT_COLOR = "#fbbf24";
const DEFAULT_FONT_COLOR = "#ffffff";
const LOCAL_COLLECTION_CSV_STORAGE_KEY_PREFIX = "novelideas_local_collection_csv_v2";
const LOCAL_COLLECTION_IMPORT_REPORT_STORAGE_KEY_PREFIX = "novelideas_local_collection_import_report_v2";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type DeckKey = "k2" | "36" | "ms_hs" | "adult";
type RecommendationSourceToggleKey = "googleBooks" | "openLibrary" | "localLibrary" | "kitsu" | "gcd" | "nyt";
type RecommendationSourceEnabled = Record<RecommendationSourceToggleKey, boolean>;
type SwipeCategoryKey = "books" | "movies" | "tv" | "games" | "youtube" | "anime" | "podcasts";

const DEFAULT_SWIPE_CATEGORIES: Record<SwipeCategoryKey, boolean> = {
  books: true, movies: true, tv: true, games: true, youtube: true, anime: true, podcasts: true,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

async function makeTinyLogoDataUrl(dataUrl: string, size = 32): Promise<string> {
  return await new Promise((resolve) => {
    try {
      if (typeof document === "undefined") return resolve(dataUrl);
      const img = document.createElement("img");
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = size; canvas.height = size;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return resolve(dataUrl);
          ctx.clearRect(0, 0, size, size);
          const sw = img.width, sh = img.height;
          const s = Math.min(sw, sh);
          const sx = Math.floor((sw - s) / 2), sy = Math.floor((sh - s) / 2);
          ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
          let hasAlpha = false;
          try {
            const imgData = ctx.getImageData(0, 0, size, size).data;
            for (let i = 3; i < imgData.length; i += 4) {
              if (imgData[i] < 250) { hasAlpha = true; break; }
            }
          } catch { hasAlpha = true; }
          resolve(hasAlpha ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.55));
        } catch { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch { resolve(dataUrl); }
  });
}

function slugifyLibraryId(name: string) {
  const raw = String(name || "").trim().toLowerCase();
  const slug = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "default-library";
}

function normalizeLibraryId(raw: string) {
  return normalizeHostedLibraryId(raw);
}

function resolveLibraryId(cfg: any) {
  const explicitId = normalizeLibraryId(cfg?.library?.id || cfg?.branding?.libraryId || "");
  if (explicitId && explicitId !== "demo") return explicitId;

  const libraryName = String(cfg?.branding?.libraryName || cfg?.library?.name || "").trim();
  if (libraryName) return slugifyLibraryId(libraryName);

  return "";
}

function resolveAdminDraftScopeId(rawLibraryId?: unknown): string {
  const normalized = normalizeLibraryId(String(rawLibraryId || "")).toLowerCase();
  return normalized || ADMIN_CONFIG_DEFAULT_SCOPE;
}

function localCollectionCsvStorageKeyForScope(scopeId: string): string {
  return localCollectionCsvStorageKeyForExactScope(resolveAdminDraftScopeId(scopeId));
}

function localCollectionImportReportStorageKeyForScope(scopeId: string): string {
  return localCollectionImportReportStorageKeyForExactScope(resolveAdminDraftScopeId(scopeId));
}

function localCollectionCsvStorageKeyForExactScope(scopeId: string): string {
  return `${LOCAL_COLLECTION_CSV_STORAGE_KEY_PREFIX}:${scopeId}`;
}

function localCollectionImportReportStorageKeyForExactScope(scopeId: string): string {
  return `${LOCAL_COLLECTION_IMPORT_REPORT_STORAGE_KEY_PREFIX}:${scopeId}`;
}

function clearScopedCollectionArtifacts(storage: { removeItem: (key: string) => void }, scopeId: string): void {
  for (const candidateScopeId of libraryIdReadCandidates(resolveAdminDraftScopeId(scopeId))) {
    storage.removeItem(localCollectionCsvStorageKeyForExactScope(candidateScopeId));
    storage.removeItem(localCollectionImportReportStorageKeyForExactScope(candidateScopeId));
  }
}

function clearDefaultScopeCollectionArtifacts(storage: { removeItem: (key: string) => void }): void {
  clearScopedCollectionArtifacts(storage, ADMIN_CONFIG_DEFAULT_SCOPE);
}

function readScopedUploadedCollectionCount(
  storage: Pick<Storage, "getItem" | "setItem">,
  scopeId: string
): number {
  const persistedCount = readLocalCollectionAcceptedCountFromLocalStorage(scopeId);
  if (persistedCount > 0) return persistedCount;
  const canonicalScopeId = resolveAdminDraftScopeId(scopeId);
  for (const candidateScopeId of libraryIdReadCandidates(canonicalScopeId)) {
    const csv = storage.getItem(localCollectionCsvStorageKeyForExactScope(candidateScopeId));
    if (csv) {
      if (candidateScopeId !== canonicalScopeId) {
        storage.setItem(localCollectionCsvStorageKeyForExactScope(canonicalScopeId), csv);
      }
      return Math.max(0, csv.split(/\r?\n/).filter((r) => r.trim().length > 0).length - 1);
    }
  }
  return 0;
}

function isPoisonedDefaultDraft(parsed: any): { poisoned: boolean; reasons: string[]; draftLibraryId: string } {
  const reasons: string[] = [];
  const draftLibraryId = resolveAdminDraftScopeId(parsed?.library?.id || parsed?.branding?.libraryId || "");
  if (draftLibraryId !== ADMIN_CONFIG_DEFAULT_SCOPE) reasons.push(`library_id:${draftLibraryId}`);
  const libraryName = String(parsed?.branding?.libraryName || parsed?.library?.name || "").trim();
  if (libraryName) reasons.push("library_name_present");
  if (parsed?.branding?.logoDataUrl || parsed?.branding?.logoTinyDataUrl) reasons.push("logo_present");
  if (parsed?.recommendations?.localLibrarySupported || parsed?.recommendations?.sourceEnabled?.localLibrary) {
    reasons.push("local_collection_enabled");
  }
  if (parsed?.admin?.pinEnabled || String(parsed?.admin?.pin || "").trim()) reasons.push("admin_pin_present");
  return { poisoned: reasons.length > 0, reasons, draftLibraryId };
}

function sanitizeDefaultScopeConfig(base: any): any {
  const next = deepClone(base);
  next.library = (next.library && typeof next.library === "object") ? next.library : {};
  next.branding = (next.branding && typeof next.branding === "object") ? next.branding : {};
  next.recommendations = (next.recommendations && typeof next.recommendations === "object") ? next.recommendations : {};
  next.recommendations.sourceEnabled =
    (next.recommendations.sourceEnabled && typeof next.recommendations.sourceEnabled === "object")
      ? next.recommendations.sourceEnabled
      : {};
  next.admin = (next.admin && typeof next.admin === "object") ? next.admin : {};
  next.library.id = "";
  next.library.ageBandDesignation = "general";
  next.branding.libraryId = "";
  next.library.name = "";
  next.branding.libraryName = "";
  next.branding.logoDataUrl = null;
  next.branding.logoTinyDataUrl = null;
  next.recommendations.localLibrarySupported = false;
  next.recommendations.sourceEnabled.localLibrary = false;
  next.admin.pinEnabled = false;
  next.admin.pin = "";
  syncSchema(next);
  next.library.id = "";
  next.branding.libraryId = "";
  return next;
}

function applyLocalCollectionOnlySourceRouting(sourceEnabled: RecommendationSourceEnabled): RecommendationSourceEnabled {
  if (!sourceEnabled.localLibrary) return sourceEnabled;
  return {
    ...sourceEnabled,
    googleBooks: false,
    openLibrary: false,
    kitsu: false,
    gcd: false,
    nyt: false,
    localLibrary: true,
  };
}

function localCollectionImportErrorMessage(error: unknown): string {
  const message = String((error as { message?: unknown } | null)?.message || "").toLowerCase();
  if (message.includes("collection_storage_quota_exceeded")) {
    return "Import succeeded, but browser storage is full. Clear site storage and import again.";
  }
  return "Import failed. Check the file and try again.";
}

function localCollectionPublishErrorMessage(error: string | null): string {
  if (error === "compression_failed") return "compression failed";
  if (error === "compressed_request_too_large") return "the compressed artifact exceeds the upload limit";
  if (error === "collection_checksum_mismatch") return "the stored checksum did not match";
  if (error?.includes("readback") || error?.includes("read_back")) return "stored-artifact read-back failed";
  if (error === "request_failed") return "the durable storage request could not be confirmed";
  return error || "verification failed";
}

function formatByteCount(bytes: number): string {
  const value = Math.max(0, Math.floor(bytes));
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value.toLocaleString()} bytes`;
}

function coveragePercent(count: number, total: number): string {
  return total > 0 ? `${Math.round(count / total * 100)}%` : "0%";
}

function hasSavedAdminPin(cfg: any): boolean {
  return /^\d{6}$/.test(String(cfg?.admin?.pin || ""));
}

function deckLabel(k: DeckKey) {
  if (k === "k2") return "Kids (K\u20132)";
  if (k === "36") return "Pre-Teens (3\u20136)";
  if (k === "ms_hs") return "Teens (Middle & High School)";
  if (k === "adult") return "Adults";
  return k;
}

function sourceLabel(s: RecommendationSourceToggleKey) {
  if (s === "googleBooks") return "Google Books";
  if (s === "openLibrary") return "Open Library";
  if (s === "localLibrary") return "This library's collection";
  if (s === "kitsu") return "Kitsu (Manga)";
  if (s === "gcd") return "ComicVine (Comics)";
  if (s === "nyt") return "New York Times (limited)";
  return s;
}

function swipeCategoryLabel(k: SwipeCategoryKey) {
  const map: Record<SwipeCategoryKey, string> = {
    books: "Books", movies: "Movies", tv: "TV Shows", games: "Games",
    youtube: "YouTube", anime: "Anime / Manga", podcasts: "Podcasts",
  };
  return map[k] ?? k;
}

// ---------------------------------------------------------------------------
// Config schema sync (structural initialization only — no logic changes)
// ---------------------------------------------------------------------------

function syncSchema(cfg: any) {
  if (!cfg || typeof cfg !== "object") return;

  cfg.branding = (cfg.branding && typeof cfg.branding === "object") ? cfg.branding : {};
  cfg.library = (cfg.library && typeof cfg.library === "object") ? cfg.library : {};

  const hasCanonName = typeof cfg.branding?.libraryName === "string";
  const hasLegacyName = typeof cfg.library?.name === "string";
  const chosenName = (hasCanonName ? cfg.branding.libraryName : (hasLegacyName ? cfg.library.name : "")).toString();
  cfg.branding.libraryName = chosenName;
  cfg.library.name = chosenName;
  const chosenId = resolveLibraryId(cfg);
  const designation = readScopedLibraryAgeBandDesignation(cfg, chosenId);
  cfg.library.id = chosenId;
  cfg.branding.libraryId = chosenId;
  cfg.library.ageBandDesignation = designation;

  cfg.enabledDecks = (cfg.enabledDecks && typeof cfg.enabledDecks === "object") ? cfg.enabledDecks : {};
  cfg.decks = (cfg.decks && typeof cfg.decks === "object") ? cfg.decks : {};
  cfg.decks.enabled = (cfg.decks.enabled && typeof cfg.decks.enabled === "object") ? cfg.decks.enabled : {};

  const deckKeys: DeckKey[] = ["k2", "36", "ms_hs", "adult"];
  for (const k of deckKeys) {
    const canonVal = cfg.enabledDecks?.[k];
    const legacyVal = cfg.decks?.enabled?.[k];
    const v: boolean = typeof canonVal === "boolean" ? canonVal : (typeof legacyVal === "boolean" ? legacyVal : true);
    cfg.enabledDecks[k] = v;
    cfg.decks.enabled[k] = v;
  }

  cfg.swipe = (cfg.swipe && typeof cfg.swipe === "object") ? cfg.swipe : {};
  cfg.swipe.categories = (cfg.swipe.categories && typeof cfg.swipe.categories === "object") ? cfg.swipe.categories : {};
  for (const k of Object.keys(DEFAULT_SWIPE_CATEGORIES) as SwipeCategoryKey[]) {
    if (typeof cfg.swipe.categories[k] !== "boolean") cfg.swipe.categories[k] = DEFAULT_SWIPE_CATEGORIES[k];
  }

  cfg.theme = (cfg.theme && typeof cfg.theme === "object") ? cfg.theme : {};
  cfg.recommendations = (cfg.recommendations && typeof cfg.recommendations === "object") ? cfg.recommendations : {};
  const localLibrarySupported = Boolean(cfg?.recommendations?.localLibrarySupported);
  const configured = cfg?.recommendations?.sourceEnabled || {};
  const legacySource = cfg?.recommendations?.source ?? cfg?.recommendation?.source;

  const sourceEnabled: RecommendationSourceEnabled = {
    googleBooks: configured?.googleBooks !== false,
    openLibrary: configured?.openLibrary !== false,
    localLibrary: localLibrarySupported ? configured?.localLibrary !== false : false,
    kitsu: configured?.kitsu !== false,
    gcd: configured?.gcd !== false,
    nyt: configured?.nyt === true,
  };

  if (!cfg?.recommendations?.sourceEnabled && typeof legacySource === "string") {
    if (legacySource === "local_collection") {
      sourceEnabled.googleBooks = false;
      sourceEnabled.openLibrary = false;
      sourceEnabled.localLibrary = localLibrarySupported;
    } else if (legacySource === "open_library") {
      sourceEnabled.googleBooks = true;
      sourceEnabled.openLibrary = true;
      sourceEnabled.localLibrary = false;
    }
  }

  cfg.recommendations.sourceEnabled = applyLocalCollectionOnlySourceRouting(sourceEnabled);

  const adultKitsuForceQuery = String(cfg.recommendations.adultKitsuOnlyForceQueryForValidation || "").trim().toLowerCase();
  if (SHOW_ADULT_KITSU_DEBUG_CONTROLS && adultKitsuForceQuery === "dystopian")
    cfg.recommendations.adultKitsuOnlyForceQueryForValidation = "dystopian";
  else delete cfg.recommendations.adultKitsuOnlyForceQueryForValidation;

  if (typeof cfg.recommendations.localLibrarySupported !== "boolean") {
    cfg.recommendations.localLibrarySupported = false;
  }
}

/** Read existing config (named keys or hex) and produce hex strings for color pickers. */
function loadColorHex(cfg: any): {
  mainColorHex: string;
  highlightColorHex: string;
  fontColorHex: string;
  autoFontColorEnabled: boolean;
} {
  // Prefer already-saved hex; fall back to named key -> hex conversion.
  let mainColorHex = cfg?.branding?.mainColorHex;
  if (!isValidHex(mainColorHex)) {
    const namedMain = cfg?.branding?.mainTheme ?? cfg?.branding?.theme ?? cfg?.theme?.mainThemeKey ?? "dark_blue";
    mainColorHex = mainKeyToHex(namedMain as ThemeKey);
  }

  let highlightColorHex = cfg?.branding?.highlightColorHex;
  if (!isValidHex(highlightColorHex)) {
    const namedHighlight = cfg?.branding?.highlight ?? cfg?.theme?.highlightKey ?? "gold_accent";
    highlightColorHex = highlightKeyToHex(namedHighlight as HighlightKey);
  }

  const autoFontColorEnabled =
    typeof cfg?.branding?.autoFontColor === "boolean" ? cfg.branding.autoFontColor : true;

  let fontColorHex = cfg?.branding?.fontColorHex;
  if (!isValidHex(fontColorHex)) {
    const namedFont = cfg?.branding?.titleTextColor ?? cfg?.theme?.titleTextColor;
    if (namedFont === "black") fontColorHex = "#000000";
    else fontColorHex = autoFontColorEnabled ? autoChooseFontColor(mainColorHex) : DEFAULT_FONT_COLOR;
  }

  return {
    mainColorHex: isValidHex(mainColorHex) ? mainColorHex : DEFAULT_MAIN_COLOR,
    highlightColorHex: isValidHex(highlightColorHex) ? highlightColorHex : DEFAULT_HIGHLIGHT_COLOR,
    fontColorHex: isValidHex(fontColorHex) ? fontColorHex : DEFAULT_FONT_COLOR,
    autoFontColorEnabled,
  };
}

function dispatchAdminConfigSavedWebEvent(storageKey: string, serializedConfig: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(ADMIN_CONFIG_CHANGED_EVENT, {
      detail: {
        key: storageKey,
        value: serializedConfig,
      },
    })
  );
}

/** Write hex color values back to config, maintaining back-compat named keys where possible. */
function applyColorHex(
  cfg: any,
  mainColorHex: string,
  highlightColorHex: string,
  fontColorHex: string,
  autoFontColorEnabled: boolean
) {
  if (!cfg.branding) cfg.branding = {};
  if (!cfg.theme) cfg.theme = {};

  cfg.branding.mainColorHex = mainColorHex;
  cfg.branding.highlightColorHex = highlightColorHex;
  cfg.branding.fontColorHex = autoFontColorEnabled ? autoChooseFontColor(mainColorHex) : fontColorHex;
  cfg.branding.autoFontColor = autoFontColorEnabled;

  // Back-compat named keys (best-effort)
  const mainKey = hexToMainKey(mainColorHex);
  if (mainKey && mainKey !== "dark_blue") {
    cfg.branding.mainTheme = mainKey;
    cfg.branding.theme = mainKey;
    cfg.theme.mainThemeKey = mainKey;
  } else {
    delete cfg.branding.mainTheme;
    delete cfg.branding.theme;
    delete cfg.theme.mainThemeKey;
  }

  const highlightKey = hexToHighlightKey(highlightColorHex);
  if (highlightKey) {
    cfg.branding.highlight = highlightKey;
    cfg.theme.highlightKey = highlightKey;
  } else {
    delete cfg.branding.highlight;
    delete cfg.theme.highlightKey;
  }

  const titleTextKey: TitleTextKey = (fontColorHex.toLowerCase() === "#000000") ? "black" : "white";
  if (titleTextKey === "white") {
    delete cfg.branding.titleTextColor;
    delete cfg.theme.titleTextColor;
  } else {
    cfg.branding.titleTextColor = titleTextKey;
    cfg.theme.titleTextColor = titleTextKey;
  }
}

// ---------------------------------------------------------------------------
// Fixed admin UI theme (dark, independent of configured app colors)
// ---------------------------------------------------------------------------

const ADMIN_THEME = {
  appBg: "#0b1e33",
  cardBg: "#10243f",
  cardBorder: "#223b6b",
  text: "#e5efff",
  subtext: "#cbd5f5",
  muted: "#93c5fd",
  inputBg: "#0b1e33",
  inputBorder: "#223b6b",
  danger: "#fecaca",
  success: "#86efac",
  accent: "#fbbf24",
  accentTextOn: "#1f2933",
  accentBorder: "#f59e0b",
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function AdminWebScreen() {
  const isWeb = Platform.OS === "web";
  const params = useLocalSearchParams();
  const explicitLibraryIdParam = Array.isArray((params as any)?.libraryId)
    ? (params as any).libraryId[0]
    : (params as any)?.libraryId;
  const explicitLibraryIdFromRoute = String(explicitLibraryIdParam || "");
  const runtimeLibraryId = getRuntimeLibraryId();
  const runtimeLibraryName = getRuntimeLibraryName();
  const adminDraftScopeId = useMemo(
    () => resolveAdminDraftScopeId(explicitLibraryIdFromRoute),
    [explicitLibraryIdFromRoute]
  );
  const adminDraftStorageKey = useMemo(
    () => adminConfigStorageKeyForScope(adminDraftScopeId),
    [adminDraftScopeId]
  );
  const adminReturnRoute = useMemo(() => {
    const hostedLibraryId = normalizeHostedLibraryId(explicitLibraryIdFromRoute);
    return hostedLibraryId ? `/${encodeURIComponent(hostedLibraryId)}` : "/";
  }, [explicitLibraryIdFromRoute]);
  const previewAcceptanceFlag = Array.isArray(params[PREVIEW_ACCEPTANCE_QUERY_PARAM])
    ? params[PREVIEW_ACCEPTANCE_QUERY_PARAM][0]
    : params[PREVIEW_ACCEPTANCE_QUERY_PARAM];
  const previewAcceptanceHarnessVisible = useMemo(
    () => isPreviewAcceptanceHarnessEnabled(previewAcceptanceFlag),
    [previewAcceptanceFlag]
  );
  const loadConfigForScope = useCallback((): {
    next: any;
    hadDraft: boolean;
    draftParseFailed: boolean;
    draftLibraryId: string;
    migratedPoisonedDefaultDraft: boolean;
    migrationReasons: string[];
  } => {
    const base = withLibraryIdentitySections(deepClone(configFile));
    let next = withLibraryIdentitySections(deepClone(base));
    let hadDraft = false;
    let draftParseFailed = false;
    let draftLibraryId = "";
    let migratedPoisonedDefaultDraft = false;
    let migrationReasons: string[] = [];
    if (!isWeb || typeof localStorage === "undefined") {
      if (adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE) {
        next.library.id = adminDraftScopeId;
        next.branding.libraryId = adminDraftScopeId;
      } else {
        next = sanitizeDefaultScopeConfig(next);
      }
      syncSchema(next);
      return { next, hadDraft, draftParseFailed, draftLibraryId, migratedPoisonedDefaultDraft, migrationReasons };
    }

    try {
      let raw: string | null = null;
      for (const candidateScopeId of libraryIdReadCandidates(adminDraftScopeId)) {
        const candidateKey = `${ADMIN_CONFIG_STORAGE_KEY_PREFIX}:${candidateScopeId}`;
        raw = localStorage.getItem(candidateKey);
        if (raw) {
          if (candidateKey !== adminDraftStorageKey) {
            localStorage.setItem(adminDraftStorageKey, raw);
          }
          break;
        }
      }
      hadDraft = Boolean(raw);
      if (raw) {
        const parsed = JSON.parse(raw);
        const inspected = isPoisonedDefaultDraft(parsed);
        draftLibraryId = inspected.draftLibraryId;
        if (adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE && inspected.poisoned) {
          migratedPoisonedDefaultDraft = true;
          migrationReasons = inspected.reasons;
          localStorage.removeItem(adminDraftStorageKey);
          clearDefaultScopeCollectionArtifacts(localStorage);
          next = sanitizeDefaultScopeConfig(base);
        } else {
          next = withLibraryIdentitySections(parsed);
        }
      }
    } catch {
      draftParseFailed = true;
      next = deepClone(base);
      if (adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE) {
        localStorage.removeItem(adminDraftStorageKey);
      }
    }

    if (adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE) {
      if (hadDraft) next.library.ageBandDesignation = readScopedLibraryAgeBandDesignation(next, adminDraftScopeId);
      next.library.id = resolveAdminDraftScopeId(next.library.id || adminDraftScopeId);
      next.branding.libraryId = resolveAdminDraftScopeId(next.branding.libraryId || adminDraftScopeId);
      syncSchema(next);
    } else {
      next = sanitizeDefaultScopeConfig(next);
    }

    return { next, hadDraft, draftParseFailed, draftLibraryId, migratedPoisonedDefaultDraft, migrationReasons };
  }, [isWeb, adminDraftScopeId, adminDraftStorageKey]);

  const [config, setConfig] = useState<any>(() => {
    return loadConfigForScope().next;
  });
  const [adminAuthorization, setAdminAuthorization] = useState<{
    status: "loading" | "authorized" | "pin_required" | "reenrollment_required" | "unavailable";
    mode: "hosted" | "local" | "open";
    libraryId: string;
  }>({
    status: adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE ? "authorized" : "loading",
    mode: "open",
    libraryId: adminDraftScopeId,
  });
  const [authorizationPin, setAuthorizationPin] = useState("");
  const [authorizationRecoverySecret, setAuthorizationRecoverySecret] = useState("");
  const [authorizationError, setAuthorizationError] = useState("");

  useEffect(() => {
    let cancelled = false;
    if (adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE) {
      setAdminAuthorization({ status: "authorized", mode: "open", libraryId: adminDraftScopeId });
      return () => { cancelled = true; };
    }
    setAdminAuthorization({ status: "loading", mode: "open", libraryId: adminDraftScopeId });
    void (async () => {
      const hosted = await getHostedAdminAuthorization(adminDraftScopeId);
      if (cancelled) return;
      if (hosted) {
        setAdminAuthorization({
          status: hosted.authorized
            ? "authorized"
            : hosted.verifierConfigured ? "pin_required" : "reenrollment_required",
          mode: "hosted",
          libraryId: adminDraftScopeId,
        });
        return;
      }
      if (!isDownloadedAdminRuntime()) {
        setAdminAuthorization({
          status: "unavailable",
          mode: "hosted",
          libraryId: adminDraftScopeId,
        });
        return;
      }
      // Local authorization must use the saved scoped configuration, not an unsaved draft.
      const pinEnabled = loadConfigForScope().next?.admin?.pinEnabled === true;
      setAdminAuthorization({
        status: !pinEnabled || isLocalAdminSessionActive(adminDraftScopeId) ? "authorized" : "pin_required",
        mode: pinEnabled ? "local" : "open",
        libraryId: adminDraftScopeId,
      });
    })();
    return () => { cancelled = true; };
  }, [adminDraftScopeId, loadConfigForScope]);
  const adminAuthorizationValid =
    adminAuthorization.status === "authorized" &&
    adminAuthorization.libraryId === adminDraftScopeId;

  // Derive initial hex colors from config once
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialColors = useMemo(() => loadColorHex(config), []);

  const [mainColorHex, setMainColorHex] = useState(initialColors.mainColorHex);
  const [highlightColorHex, setHighlightColorHex] = useState(initialColors.highlightColorHex);
  const [fontColorHex, setFontColorHex] = useState(initialColors.fontColorHex);
  const [autoFontColor, setAutoFontColor] = useState(initialColors.autoFontColorEnabled);

  // Update font color live when Auto is on and main color changes
  useEffect(() => {
    if (autoFontColor) setFontColorHex(autoChooseFontColor(mainColorHex));
  }, [autoFontColor, mainColorHex]);

  // Dirty tracking
  const savedConfigRef = useRef(JSON.stringify(config));
  const savedColorsRef = useRef({ mainColorHex, highlightColorHex, fontColorHex, autoFontColor });
  const [isDirty, setIsDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");
  const [saveErrorDetails, setSaveErrorDetails] = useState<SharedLibraryConfigSaveDiagnostics | null>(null);
  const [adminScopeLoading, setAdminScopeLoading] = useState(false);
  const [adminScopeLoadError, setAdminScopeLoadError] = useState(false);
  const [pinDraft, setPinDraft] = useState("");
  const [pinEditorVisible, setPinEditorVisible] = useState(() => !hasSavedAdminPin(config) && !!config?.admin?.pinEnabled);
  const [pinStatus, setPinStatus] = useState<"idle" | "saved">("idle");
  const [setupGuideVisible, setSetupGuideVisible] = useState(false);
  const [adminLibraries, setAdminLibraries] = useState<SavedLibrary[]>(() => {
    try {
      return readAdminLibraries(typeof localStorage === "undefined" ? null : localStorage);
    } catch {
      return [];
    }
  });
  const [previewAcceptanceMode, setPreviewAcceptanceMode] = useState<PreviewAcceptanceDashboardMode>(() =>
    readPreviewAcceptanceDashboardModeFromDocument()
  );

  useEffect(() => {
    let cancelled = false;
    const {
      next,
      hadDraft,
      draftParseFailed,
      draftLibraryId,
      migratedPoisonedDefaultDraft,
      migrationReasons,
    } = loadConfigForScope();
    const colors = loadColorHex(next);
    setConfig(next);
    setMainColorHex(colors.mainColorHex);
    setHighlightColorHex(colors.highlightColorHex);
    setFontColorHex(colors.fontColorHex);
    setAutoFontColor(colors.autoFontColorEnabled);
    savedConfigRef.current = JSON.stringify(next);
    savedColorsRef.current = {
      mainColorHex: colors.mainColorHex,
      highlightColorHex: colors.highlightColorHex,
      fontColorHex: colors.fontColorHex,
      autoFontColor: colors.autoFontColorEnabled,
    };
    if (migratedPoisonedDefaultDraft) {
      setUploadedCollectionCount(0);
      setImportStatus({ phase: "idle", pct: 0, label: "" });
    }
    setSaveStatus("idle");
    setSaveErrorDetails(null);
    setPinDraft("");
    setPinEditorVisible(!hasSavedAdminPin(next) && !!next?.admin?.pinEnabled);
    setPinStatus("idle");
    setIsDirty(false);
    setAdminScopeLoadError(false);
    const loadedLibraryName = String(
      next?.branding?.libraryName || next?.library?.name || runtimeLibraryName || "",
    ).trim();
    if (adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE && loadedLibraryName && (hadDraft || runtimeLibraryName)) {
      try {
        setAdminLibraries(rememberAdminLibrary(localStorage, {
          libraryId: adminDraftScopeId,
          libraryName: loadedLibraryName,
        }));
      } catch {}
    }
    try {
      if (migratedPoisonedDefaultDraft) {
        console.info("[admin][default_scope_draft_migrated]", {
          adminDraftStorageKey,
          draftLibraryId,
          reasons: migrationReasons,
        });
      }
      console.info("[admin][init_context]", {
        pathname: typeof window !== "undefined" ? window.location.pathname : "",
        search: typeof window !== "undefined" ? window.location.search : "",
        libraryIdFromRouteParam: String(explicitLibraryIdParam || ""),
        runtimeLibraryId,
        adminDraftStorageKey,
        hadDraft,
        draftParseFailed,
        draftLibraryId,
        normalizedScopeLibraryId: adminDraftScopeId,
        finalStateLibraryId: resolveLibraryId(next),
      });
    } catch {}
    if (
      adminAuthorizationValid &&
      !hadDraft &&
      adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE
    ) {
      setAdminScopeLoading(true);
      void (async () => {
        try {
          const result = await loadSharedLibraryConfigWithDiagnostics(adminDraftScopeId, false);
          if (cancelled) return;
          if (!result.config) {
            setAdminScopeLoadError(true);
            return;
          }
          const shared = withLibraryIdentitySections(deepClone(result.config));
          shared.library.ageBandDesignation = readScopedLibraryAgeBandDesignation(shared, adminDraftScopeId);
          shared.library.id = adminDraftScopeId;
          shared.branding.libraryId = adminDraftScopeId;
          syncSchema(shared);
          const sharedColors = loadColorHex(shared);
          setConfig(shared);
          setMainColorHex(sharedColors.mainColorHex);
          setHighlightColorHex(sharedColors.highlightColorHex);
          setFontColorHex(sharedColors.fontColorHex);
          setAutoFontColor(sharedColors.autoFontColorEnabled);
          savedConfigRef.current = JSON.stringify(shared);
          savedColorsRef.current = {
            mainColorHex: sharedColors.mainColorHex,
            highlightColorHex: sharedColors.highlightColorHex,
            fontColorHex: sharedColors.fontColorHex,
            autoFontColor: sharedColors.autoFontColorEnabled,
          };
          setPinEditorVisible(!hasSavedAdminPin(shared) && !!configRecord(shared.admin).pinEnabled);
          setIsDirty(false);
          const sharedLibraryName = String(shared.branding.libraryName || shared.library.name || "").trim();
          if (sharedLibraryName) {
            setAdminLibraries(rememberAdminLibrary(localStorage, {
              libraryId: adminDraftScopeId,
              libraryName: sharedLibraryName,
            }));
          }
        } catch {
          if (!cancelled) setAdminScopeLoadError(true);
        } finally {
          if (!cancelled) setAdminScopeLoading(false);
        }
      })();
    } else {
      setAdminScopeLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [loadConfigForScope, adminDraftStorageKey, explicitLibraryIdParam, runtimeLibraryId, runtimeLibraryName, adminDraftScopeId, adminAuthorizationValid]);

  useEffect(() => {
    const configChanged = JSON.stringify(config) !== savedConfigRef.current;
    const colorsChanged =
      mainColorHex !== savedColorsRef.current.mainColorHex ||
      highlightColorHex !== savedColorsRef.current.highlightColorHex ||
      fontColorHex !== savedColorsRef.current.fontColorHex ||
      autoFontColor !== savedColorsRef.current.autoFontColor;
    setIsDirty(configChanged || colorsChanged);
    if (configChanged || colorsChanged) {
      setSaveStatus("idle");
      setSaveErrorDetails(null);
    }
  }, [config, mainColorHex, highlightColorHex, fontColorHex, autoFontColor]);

  type ImportPhase = 'idle' | 'reading' | 'parsing' | 'saving' | 'done' | 'error';
  const [importStatus, setImportStatus] = useState<{ phase: ImportPhase; pct: number; label: string }>(
    { phase: 'idle', pct: 0, label: '' }
  );

  const [uploadedCollectionCount, setUploadedCollectionCount] = useState<number>(() => {
    try {
      if (!isWeb || typeof localStorage === "undefined") return 0;
      return readScopedUploadedCollectionCount(localStorage, adminDraftScopeId);
    } catch { return 0; }
  });
  const [collectionHealth, setCollectionHealth] = useState<LocalCollectionHealth | null>(null);
  const [collectionAttemptHealth, setCollectionAttemptHealth] = useState<LocalCollectionHealth | null>(null);
  const [collectionVersion, setCollectionVersion] = useState<LocalCollectionVersionMetadata | null>(null);
  const [collectionHealthDetailsVisible, setCollectionHealthDetailsVisible] = useState(false);
  const [rejectedRecordsReport, setRejectedRecordsReport] = useState<LocalCollectionRejectedRecordsReport | null>(null);
  const [expandedRejectedRecordId, setExpandedRejectedRecordId] = useState<string | null>(null);
  const [showAllRejectedRecords, setShowAllRejectedRecords] = useState(false);
  const activeRejectedRecordsReport =
    rejectedRecordsReport?.artifactId === collectionVersion?.artifactId ? rejectedRecordsReport : null;
  const visibleRejectedRecords = useMemo(
    () => activeRejectedRecordsReport?.records.slice(0, showAllRejectedRecords ? undefined : 25) || [],
    [activeRejectedRecordsReport, showAllRejectedRecords],
  );

  useEffect(() => {
    if (!isWeb || typeof localStorage === "undefined") {
      setUploadedCollectionCount(0);
      return;
    }
    let cancelled = false;
    const initialCount = readScopedUploadedCollectionCount(localStorage, adminDraftScopeId);
    setUploadedCollectionCount(initialCount);
    setCollectionAttemptHealth(null);
    setRejectedRecordsReport(null);
    void loadLocalCollectionRecommendationArtifact(
      adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE ? undefined : adminDraftScopeId
    ).then((artifact) => {
      if (cancelled) return;
      if (!artifact) {
        setUploadedCollectionCount(initialCount);
        setCollectionHealth(null);
        setCollectionVersion(null);
        setRejectedRecordsReport(null);
        return;
      }
      setCollectionHealth(artifact.health || null);
      setCollectionVersion(artifact.collectionVersion || null);
      setRejectedRecordsReport(artifact.adminRejectedRecordsReport || null);
      const acceptedCount = Number(artifact.summary?.acceptedTitles || 0);
      if (Number.isFinite(acceptedCount) && acceptedCount >= 0) {
        setUploadedCollectionCount(acceptedCount);
        return;
      }
      if (Array.isArray((artifact as any).records)) {
        setUploadedCollectionCount((artifact as any).records.length);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adminDraftScopeId, isWeb]);

  useEffect(() => {
    if (
      !adminAuthorizationValid ||
      adminAuthorization.mode === "local" ||
      adminDraftScopeId === ADMIN_CONFIG_DEFAULT_SCOPE ||
      !collectionVersion?.artifactId
    ) {
      return;
    }
    let cancelled = false;
    void loadSharedLibraryCollectionRejectedRecords(adminDraftScopeId).then(async (report) => {
      if (cancelled) return;
      if (
        report &&
        report.schemaVersion === "local_collection_rejected_records_v1" &&
        report.libraryId.toLowerCase() === adminDraftScopeId.toLowerCase() &&
        report.artifactId === collectionVersion.artifactId &&
        Array.isArray(report.records)
      ) {
        setRejectedRecordsReport(report);
      } else if (report) {
        const hostedArtifact = await loadSharedLibraryCollection(adminDraftScopeId);
        if (cancelled) return;
        const hostedVersion = hostedArtifact?.collectionVersion as LocalCollectionVersionMetadata | undefined;
        if (hostedVersion?.artifactId === report.artifactId) {
          setCollectionVersion(hostedVersion);
          setCollectionHealth((hostedArtifact?.health as LocalCollectionHealth | undefined) || null);
          setRejectedRecordsReport(report);
        } else {
          setRejectedRecordsReport(null);
        }
      } else {
        setRejectedRecordsReport(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    adminAuthorization.mode,
    adminAuthorizationValid,
    adminDraftScopeId,
    collectionVersion?.artifactId,
  ]);

  // Derived
  const libraryName = String(config?.branding?.libraryName || config?.library?.name || "").trim();
  const libraryId = useMemo(() => resolveLibraryId(config), [config]);
  const hostedConfigUrl = useMemo(
    () => (libraryId ? `https://novelideas.app/${libraryId}` : "https://novelideas.app/"),
    [libraryId]
  );
  const configText = useMemo(() => JSON.stringify(config, null, 2), [config]);
  const adultKitsuOnlyForceQueryForValidation =
    config?.recommendations?.adultKitsuOnlyForceQueryForValidation === "dystopian" ? "dystopian" : "";
  const qrPayload = hostedConfigUrl;
  const qrTooBig = qrPayload.length > 2200;

  const t = ADMIN_THEME;

  // ---------------------------------------------------------------------------
  // State setters
  // ---------------------------------------------------------------------------

  const setPath = useCallback((path: string[], value: any) => {
    setConfig((prev: any) => {
      const next = deepClone(prev);
      let cur = next;
      for (let i = 0; i < path.length - 1; i++) {
        const k = path[i];
        if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {};
        cur = cur[k];
      }
      cur[path[path.length - 1]] = value;
      syncSchema(next);
      return next;
    });
  }, []);

  const togglePathBool = useCallback((path: string[]) => {
    setConfig((prev: any) => {
      const next = deepClone(prev);
      let cur = next;
      for (let i = 0; i < path.length - 1; i++) {
        const k = path[i];
        if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {};
        cur = cur[k];
      }
      const last = path[path.length - 1];
      cur[last] = !cur[last];
      syncSchema(next);
      return next;
    });
  }, []);

  const setAdminPinEnabled = useCallback((enabled: boolean) => {
    setPath(["admin", "pinEnabled"], enabled);
    setPinStatus("idle");
    setPinDraft("");
    setPinEditorVisible(enabled && !hasSavedAdminPin(config));
  }, [config, setPath]);

  const toggleSwipeCategory = useCallback((k: SwipeCategoryKey) => {
    setConfig((prev: any) => {
      const next = deepClone(prev);
      syncSchema(next);
      const current = { ...DEFAULT_SWIPE_CATEGORIES, ...(next?.swipe?.categories || {}) };
      current[k] = !current[k];
      if (!Object.values(current).some(Boolean)) current.books = true;
      next.swipe.categories = current;
      syncSchema(next);
      return next;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Theme utility actions (draft-only, do not save until Save is pressed)
  // ---------------------------------------------------------------------------

  const resetThemeToDefault = useCallback(() => {
    setMainColorHex(DEFAULT_MAIN_COLOR);
    setHighlightColorHex(DEFAULT_HIGHLIGHT_COLOR);
    setAutoFontColor(true);
    setFontColorHex(autoChooseFontColor(DEFAULT_MAIN_COLOR));
  }, []);

  const resetAllToDefaults = useCallback(() => {
    let base = withLibraryIdentitySections(deepClone(configFile));
    if (adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE) {
      base.library.id = adminDraftScopeId;
      base.branding.libraryId = adminDraftScopeId;
      syncSchema(base);
    } else {
      base = sanitizeDefaultScopeConfig(base);
      if (isWeb && typeof localStorage !== "undefined") {
        clearDefaultScopeCollectionArtifacts(localStorage);
      }
    }
    const colors = loadColorHex(base);

    if (isWeb && typeof localStorage !== "undefined") {
      applyWebHighlightColor(colors.highlightColorHex);
    }

    setConfig(base);
    setMainColorHex(colors.mainColorHex);
    setHighlightColorHex(colors.highlightColorHex);
    setFontColorHex(colors.fontColorHex);
    setAutoFontColor(colors.autoFontColorEnabled);
    setUploadedCollectionCount(0);
    setImportStatus({ phase: "idle", pct: 0, label: "" });
    setSaveStatus("idle");
    setSaveErrorDetails(null);
  }, [adminDraftScopeId, isWeb]);

  const copyMainToHighlight = useCallback(() => setHighlightColorHex(mainColorHex), [mainColorHex]);
  const copyHighlightToMain = useCallback(() => {
    setMainColorHex(highlightColorHex);
    if (autoFontColor) setFontColorHex(autoChooseFontColor(highlightColorHex));
  }, [highlightColorHex, autoFontColor]);

  // ---------------------------------------------------------------------------
  // Logo
  // ---------------------------------------------------------------------------

  const onUploadLogoWeb = async () => {
    try {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || "");
          setPath(["branding", "logoDataUrl"], dataUrl);
          const tiny = await makeTinyLogoDataUrl(dataUrl, 32);
          setPath(["branding", "logoTinyDataUrl"], tiny);
        };
        reader.readAsDataURL(file);
      };
      input.click();
    } catch {
      Alert.alert("Upload logo", "File upload is only available on web.");
    }
  };

  const onRemoveLogo = () => {
    setPath(["branding", "logoDataUrl"], null);
    setPath(["branding", "logoTinyDataUrl"], null);
  };

  // ---------------------------------------------------------------------------
  // Local Collection upload
  // ---------------------------------------------------------------------------

  const onUploadCollectionWeb = () => {
    if (!adminAuthorizationValid) {
      setAuthorizationError("Enter the Admin PIN before importing a collection.");
      return;
    }
    if (!isWeb || typeof document === "undefined" || typeof localStorage === "undefined") {
      Alert.alert("Upload unavailable", "Collection upload is available on desktop web.");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv,.txt,.mrc,.marc,.001,application/octet-stream";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      setCollectionAttemptHealth(null);
      setExpandedRejectedRecordId(null);
      setShowAllRejectedRecords(false);
      const sourceFilename = file.name || "collection.csv";
      const isMarcUpload = /\.(mrc|marc|001)$/i.test(sourceFilename);
      setImportStatus({ phase: 'reading', pct: 5, label: 'Reading file…' });
      const reader = new FileReader();
      reader.onprogress = (e) => {
        if (e.lengthComputable) {
          // File-read phase = 0-40% of total
          const readPct = Math.max(5, Math.round((e.loaded / e.total) * 40));
          setImportStatus({ phase: 'reading', pct: readPct, label: 'Reading file…' });
        }
      };
      reader.onload = () => {
        // Flush the reading→parsing UI update before the synchronous parse blocks the thread
        setImportStatus({ phase: 'parsing', pct: 45, label: 'Parsing records…' });
        setTimeout(async () => {
          try {
            const collectionName = String(config?.branding?.libraryName || "").trim() || undefined;
            let artifact;
            if (isMarcUpload) {
              artifact = importLocalCollectionMarc({
                marcBinary: new Uint8Array(reader.result as ArrayBuffer),
                sourceFilename,
                collectionName,
                libraryId: adminDraftScopeId,
              });
            } else {
              artifact = importLocalCollectionCsv({
                csvText: String(reader.result || ""),
                sourceFilename,
                collectionName,
                libraryId: adminDraftScopeId,
              });
            }
            const preflightArtifact = buildRecommendationArtifact(artifact, { publishStatus: "local_only" });
            if (preflightArtifact.health?.status === "failed") {
              setCollectionAttemptHealth(preflightArtifact.health);
              setImportStatus({
                phase: "error",
                pct: 0,
                label: `Collection import failed. ${preflightArtifact.health.failures.join(" ")}`,
              });
              return;
            }
            setImportStatus({ phase: 'saving', pct: 92, label: 'Saving…' });
            const sharedLibraryId = resolveLibraryId(config);
            let sharedPublishNote = "";
            let verifiedRecommendationArtifact;
            if (sharedLibraryId && adminAuthorization.mode !== "local") {
              const size = measureSharedLocalCollectionPublishBytes(sharedLibraryId, artifact);
              console.info("[local-collection] shared publish bytes", {
                libraryId: sharedLibraryId,
                artifactUtf8Bytes: size.artifactUtf8Bytes,
                requestUtf8Bytes: size.requestUtf8Bytes,
              });
              const publishResult = await publishAndVerifySharedLocalCollectionRecommendationArtifact(sharedLibraryId, artifact);
              if (publishResult.success) {
                verifiedRecommendationArtifact = publishResult.artifact;
                setCollectionHealth(publishResult.health);
                setCollectionAttemptHealth(null);
                setCollectionVersion(publishResult.artifact.collectionVersion || null);
                setRejectedRecordsReport(publishResult.artifact.adminRejectedRecordsReport || null);
                sharedPublishNote = size.exceedsFunctionLimit
                  ? ` Published and verified using compressed transfer.`
                  : ` Published and verified from durable read-back.`;
              } else {
                setCollectionAttemptHealth(publishResult.health);
                const previous = publishResult.previousArtifact;
                setImportStatus({
                  phase: "error",
                  pct: 0,
                  label: publishResult.previousArtifactRetained
                    ? previous
                      ? `New upload failed (${localCollectionPublishErrorMessage(publishResult.error)}). Previous collection remains active: ${previous.importedCount.toLocaleString()} titles from ${new Date(previous.uploadedAt).toLocaleDateString()}.`
                      : `New upload failed (${localCollectionPublishErrorMessage(publishResult.error)}). No collection was activated.`
                    : `The upload could not be fully verified (${localCollectionPublishErrorMessage(publishResult.error)}). Reload Librarian Settings to confirm which collection is active.`,
                });
                return;
              }
            }
            if (isMarcUpload) {
              localStorage.removeItem(localCollectionCsvStorageKeyForScope(adminDraftScopeId));
            } else {
              localStorage.setItem(localCollectionCsvStorageKeyForScope(adminDraftScopeId), String(reader.result || ""));
            }
            await persistLocalCollectionRecommendationArtifact(artifact, {
              recommendationArtifact: verifiedRecommendationArtifact,
            });
            if (!verifiedRecommendationArtifact) {
              const localArtifact = await loadLocalCollectionRecommendationArtifact(adminDraftScopeId);
              setCollectionHealth(localArtifact?.health || null);
              setCollectionAttemptHealth(null);
              setCollectionVersion(localArtifact?.collectionVersion || null);
              setRejectedRecordsReport(localArtifact?.adminRejectedRecordsReport || null);
            }
            localStorage.setItem(
              localCollectionImportReportStorageKeyForScope(adminDraftScopeId),
              JSON.stringify({
                summary: artifact.summary,
                health: verifiedRecommendationArtifact?.health || null,
                collectionVersion: verifiedRecommendationArtifact?.collectionVersion || null,
              })
            );
            setUploadedCollectionCount(artifact.summary.acceptedTitles);
            // Mark collection as available (supported) but do NOT auto-enable the source toggle.
            setPath(["recommendations", "localLibrarySupported"], true);
            const accepted = artifact.summary.acceptedTitles;
            const warnings = artifact.summary.warnings;
            setImportStatus({
              phase: 'done',
              pct: 100,
              label: `${accepted.toLocaleString()} titles imported${
                warnings > 0 ? ` (${warnings} warning${warnings === 1 ? '' : 's'})` : ''
              }${sharedPublishNote}`,
            });
            setTimeout(() => setImportStatus({ phase: 'idle', pct: 0, label: '' }), 5000);
          } catch (error) {
            setImportStatus({ phase: 'error', pct: 0, label: localCollectionImportErrorMessage(error) });
            setTimeout(() => setImportStatus({ phase: 'idle', pct: 0, label: '' }), 6000);
          }
        }, 0);
      };
      reader.onerror = () => {
        setImportStatus({ phase: 'error', pct: 0, label: 'Could not read file.' });
        setTimeout(() => setImportStatus({ phase: 'idle', pct: 0, label: '' }), 6000);
      };
      if (isMarcUpload) {
        reader.readAsArrayBuffer(file);
      } else {
        reader.readAsText(file);
      }
    };
    input.click();
  };

  const onDownloadRejectedRecords = useCallback(() => {
    if (!activeRejectedRecordsReport || typeof document === "undefined" || typeof URL === "undefined") return;
    const csv = rejectedRecordsReportToCsv(activeRejectedRecordsReport);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safeLibraryId = activeRejectedRecordsReport.libraryId.replace(/[^a-z0-9_-]/gi, "-");
    anchor.href = url;
    anchor.download = `${safeLibraryId}-${activeRejectedRecordsReport.artifactId}-rejected-records.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [activeRejectedRecordsReport]);

  // ---------------------------------------------------------------------------
  // Save / Discard
  // ---------------------------------------------------------------------------

  const persistDraftConfig = useCallback(async (configOverride?: any) => {
    try {
      if (!adminAuthorizationValid) {
        setAuthorizationError("Enter the Admin PIN before saving changes.");
        return false;
      }
      setSaveErrorDetails(null);
      const next = deepClone(configOverride ?? config);
      const effectiveFontColor = autoFontColor ? autoChooseFontColor(mainColorHex) : fontColorHex;
      applyColorHex(next, mainColorHex, highlightColorHex, effectiveFontColor, autoFontColor);
      syncSchema(next);
      const idValidation = validateLibraryIdForSave(resolveLibraryId(next), explicitLibraryIdFromRoute);
      if (!idValidation.valid) {
        setSaveStatus("error");
        setSaveErrorDetails({
          timestamp: new Date().toISOString(),
          requestUrl: "/api/library-config",
          libraryId: idValidation.normalizedId,
          correlationId: "validation",
          payloadUtf8Bytes: 0,
          requestUtf8Bytes: 0,
          httpStatus: null,
          responseContentType: null,
          requestReachedApiRoute: false,
          appErrorCode: "library_id_too_short",
          responseBodySnippet: idValidation.message,
          success: false,
        });
        return false;
      }
      const serializedNext = JSON.stringify(next);
      const nextLibraryId = resolveLibraryId(next);
      const targetDraftStorageKey = adminConfigStorageKeyForScope(nextLibraryId || adminDraftScopeId);
      const payloadUtf8Bytes =
        typeof TextEncoder !== "undefined" ? new TextEncoder().encode(serializedNext).length : serializedNext.length;

      if (nextLibraryId && adminAuthorization.mode !== "local") {
        console.info("[app_admin-web] save_click", {
          libraryId: nextLibraryId,
          payloadUtf8Bytes,
          adminDraftStorageKey: targetDraftStorageKey,
        });
        const sharedSave = await saveSharedLibraryConfigWithDiagnostics(nextLibraryId, next as Record<string, unknown>);
        if (!sharedSave.success) {
          setSaveErrorDetails(sharedSave);
          throw new Error("shared_config_save_failed");
        }
        const nextLibraryName = String(next?.branding?.libraryName || next?.library?.name || "").trim();
        if (nextLibraryName) {
          setAdminLibraries(rememberAdminLibrary(localStorage, {
            libraryId: nextLibraryId,
            libraryName: nextLibraryName,
          }));
        }
        if (resolveAdminDraftScopeId(nextLibraryId) !== adminDraftScopeId) {
          router.replace(`/app_admin-web?libraryId=${encodeURIComponent(nextLibraryId)}` as any);
        }
      }
      if (isWeb && typeof localStorage !== "undefined") {
        localStorage.setItem(targetDraftStorageKey, serializedNext);
        applyWebHighlightColor(next?.branding?.highlightColorHex || highlightColorHex);
        dispatchAdminConfigSavedWebEvent(targetDraftStorageKey, serializedNext);
      }

      setConfig(next);
      // Sync fontColorHex state with the effective value that was saved so dirty
      // tracking doesn't re-trigger immediately after save when autoFontColor is on.
      setFontColorHex(effectiveFontColor);
      savedConfigRef.current = serializedNext;
      savedColorsRef.current = { mainColorHex, highlightColorHex, fontColorHex: effectiveFontColor, autoFontColor };
      setIsDirty(false);
      setSaveStatus("saved");
      setSaveErrorDetails(null);
      // Only clear "saved" status; don't overwrite an "error" that arrives from a concurrent call.
      setTimeout(() => setSaveStatus((s) => (s === "saved" ? "idle" : s)), 3000);
      return true;
    } catch {
      setSaveStatus("error");
      setSaveErrorDetails((prev) => prev ?? {
        timestamp: new Date().toISOString(),
        requestUrl: "/api/library-config",
        libraryId: libraryId || "",
        correlationId: "unavailable",
        payloadUtf8Bytes: 0,
        requestUtf8Bytes: 0,
        httpStatus: null,
        responseContentType: null,
        requestReachedApiRoute: false,
        appErrorCode: "save_failed",
        responseBodySnippet: null,
        success: false,
      });
      return false;
    }
  }, [config, autoFontColor, mainColorHex, highlightColorHex, fontColorHex, isWeb, libraryId, adminDraftScopeId, explicitLibraryIdFromRoute, adminAuthorizationValid]);

  const onSave = useCallback(() => {
    void persistDraftConfig();
  }, [persistDraftConfig]);

  const onSaveAndReturn = useCallback(() => {
    void (async () => {
      if (!(await persistDraftConfig())) return;
      router.replace(adminReturnRoute as any);
    })();
  }, [adminReturnRoute, persistDraftConfig]);

  const onClose = useCallback(() => {
    if (!isDirty) {
      router.replace(adminReturnRoute as any);
      return;
    }

    const message = "You have unsaved Librarian Settings changes. Close and discard them?";
    if (typeof window !== "undefined") {
      if (window.confirm(message)) router.replace(adminReturnRoute as any);
      return;
    }

    Alert.alert("Discard unsaved changes?", message, [
      { text: "Keep Editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => router.replace(adminReturnRoute as any) },
    ]);
  }, [adminReturnRoute, isDirty]);

  const preparePreviewAcceptancePin = useCallback(() => {
    setPreviewAcceptanceHarnessEnabled(true);
    setConfig((prev: any) => {
      const next = deepClone(prev);
      next.admin = typeof next.admin === "object" && next.admin ? next.admin : {};
      next.admin.pinEnabled = true;
      next.admin.pin = PREVIEW_ACCEPTANCE_PIN;
      syncSchema(next);
      return next;
    });
  }, []);

  const applyPreviewAcceptanceMode = useCallback((mode: PreviewAcceptanceDashboardMode) => {
    setPreviewAcceptanceHarnessEnabled(true);
    writePreviewAcceptanceDashboardModeCookie(mode);
    setPreviewAcceptanceMode(mode);
  }, []);

  const onDiscard = useCallback(() => {
    const { next } = loadConfigForScope();
    const colors = loadColorHex(next);
    setMainColorHex(colors.mainColorHex);
    setHighlightColorHex(colors.highlightColorHex);
    setFontColorHex(colors.fontColorHex);
    setAutoFontColor(colors.autoFontColorEnabled);
    setConfig(next);
    savedConfigRef.current = JSON.stringify(next);
    savedColorsRef.current = {
      mainColorHex: colors.mainColorHex,
      highlightColorHex: colors.highlightColorHex,
      fontColorHex: colors.fontColorHex,
      autoFontColor: colors.autoFontColorEnabled,
    };
    setIsDirty(false);
    setSaveStatus("idle");
    setSaveErrorDetails(null);
    setPinDraft("");
    setPinEditorVisible(!hasSavedAdminPin(next) && !!next?.admin?.pinEnabled);
    setPinStatus("idle");
  }, [loadConfigForScope]);

  // ---------------------------------------------------------------------------
  // Non-web fallback
  // ---------------------------------------------------------------------------

  if (!isWeb) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#e5efff" }}>Librarian Settings (desktop web only)</Text>
      </View>
    );
  }

  // ---------------------------------------------------------------------------
  // Derived state for recommendation sources
  // ---------------------------------------------------------------------------

  const localLibrarySupported = Boolean(config?.recommendations?.localLibrarySupported);
  const localLibraryEnabled =
    localLibrarySupported && Boolean(config?.recommendations?.sourceEnabled?.localLibrary);
  const noSourceEnabled =
    !config?.recommendations?.sourceEnabled?.googleBooks &&
    !config?.recommendations?.sourceEnabled?.openLibrary &&
    !localLibraryEnabled &&
    !config?.recommendations?.sourceEnabled?.kitsu &&
    !config?.recommendations?.sourceEnabled?.gcd &&
    !config?.recommendations?.sourceEnabled?.nyt;

  const adminPinEnabled = !!config?.admin?.pinEnabled;
  const adminPinSaved = hasSavedAdminPin(config);
  const pinSaveDisabled = !adminPinEnabled || pinDraft.length !== 6;

  const onSavePin = useCallback(() => {
    if (!adminPinEnabled || pinDraft.length !== 6) return;
    void (async () => {
      const next = deepClone(config);
      next.admin = typeof next.admin === "object" && next.admin ? next.admin : {};
      next.admin.pinEnabled = true;
      next.admin.pin = pinDraft;
      const saved = await persistDraftConfig(next);
      if (!saved) return;
      setPinDraft("");
      setPinEditorVisible(false);
      setPinStatus("saved");
      setTimeout(() => setPinStatus((current) => (current === "saved" ? "idle" : current)), 3000);
    })();
  }, [adminPinEnabled, config, persistDraftConfig, pinDraft]);

  const onChangePin = useCallback(() => {
    setPinDraft("");
    setPinEditorVisible(true);
    setPinStatus("idle");
  }, []);

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  const Divider = () => <View style={[styles.divider, { backgroundColor: t.cardBorder }]} />;

  const SectionTitle = ({ children }: { children: string }) => (
    <Text style={[styles.sectionTitle, { color: t.text }]}>{children}</Text>
  );

  const Note = ({ children, color }: { children: React.ReactNode; color?: string }) => (
    <Text style={[styles.note, { color: color ?? t.subtext }]}>{children}</Text>
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const showStickyBar = isDirty || saveStatus === "saved";
  const libraryIdValidation = validateLibraryIdForSave(
    String(config?.library?.id || config?.branding?.libraryId || ""),
    explicitLibraryIdFromRoute,
  );

  const switchAdminLibrary = (savedLibrary: SavedLibrary) => {
    router.replace(`/app_admin-web?libraryId=${encodeURIComponent(savedLibrary.libraryId)}` as any);
  };

  const createNewLibrary = () => {
    router.replace("/app_admin-web" as any);
  };

  if (!adminAuthorizationValid) {
    const reenrollmentRequired = adminAuthorization.status === "reenrollment_required";
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: t.appBg, padding: 24 }}>
        <View style={[styles.wrap, { maxWidth: 460, borderColor: t.cardBorder, backgroundColor: t.cardBg }]}>
          <Text style={{ color: t.text, fontSize: 22, fontWeight: "900", textAlign: "center" }}>
            Librarian Settings
          </Text>
          <Text style={{ color: reenrollmentRequired ? t.danger : t.subtext, marginTop: 12, textAlign: "center" }}>
            {adminAuthorization.status === "loading"
              ? "Checking Admin PIN authorization..."
              : adminAuthorization.status === "unavailable"
                ? "Admin authorization is unavailable. Settings remain locked."
              : reenrollmentRequired
                ? "This library's Admin PIN must be securely re-enrolled before hosted settings can be opened."
                : "Enter the six-digit Admin PIN to continue."}
          </Text>
          {adminAuthorization.status === "pin_required" || reenrollmentRequired ? (
            <>
              {reenrollmentRequired ? (
                <TextInput
                  value={authorizationRecoverySecret}
                  onChangeText={(value) => {
                    setAuthorizationRecoverySecret(value);
                    setAuthorizationError("");
                  }}
                  secureTextEntry
                  placeholder="Deployment recovery secret"
                  placeholderTextColor={t.muted}
                  style={[styles.input, { marginTop: 18, color: t.text, borderColor: t.inputBorder, backgroundColor: t.inputBg }]}
                  accessibilityLabel="Admin PIN recovery secret"
                />
              ) : null}
              <TextInput
                value={authorizationPin}
                onChangeText={(value) => {
                  setAuthorizationPin(value.replace(/\D/g, "").slice(0, 6));
                  setAuthorizationError("");
                }}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="6-digit PIN"
                placeholderTextColor={t.muted}
                style={[styles.input, { marginTop: reenrollmentRequired ? 10 : 18, color: t.text, borderColor: t.inputBorder, backgroundColor: t.inputBg }]}
                accessibilityLabel="Admin PIN"
              />
              {authorizationError ? <Text style={{ color: t.danger, marginTop: 10 }}>{authorizationError}</Text> : null}
              <TouchableOpacity
                style={[styles.btn, { marginTop: 14, borderColor: t.accentBorder, backgroundColor: t.accent }]}
                onPress={() => {
                  void (async () => {
                    if (!/^\d{6}$/.test(authorizationPin)) {
                      setAuthorizationError("Enter the complete six-digit PIN.");
                      return;
                    }
                    if (adminAuthorization.mode === "hosted") {
                      const result = reenrollmentRequired
                        ? await reenrollHostedAdminPin(adminDraftScopeId, authorizationPin, authorizationRecoverySecret)
                        : await verifyHostedAdminPin(adminDraftScopeId, authorizationPin);
                      if (!result.authorized) {
                        setAuthorizationError(result.error === "admin_pin_reenrollment_required"
                          ? "This PIN must be re-enrolled by the library administrator."
                          : "Incorrect PIN.");
                        return;
                      }
                    } else {
                      const expectedPin = String(config?.admin?.pin || "");
                      if (authorizationPin !== expectedPin) {
                        setAuthorizationError("Incorrect PIN.");
                        return;
                      }
                      activateLocalAdminSession(adminDraftScopeId, "admin_route");
                    }
                    setAuthorizationPin("");
                    setAuthorizationRecoverySecret("");
                    setAuthorizationError("");
                    setAdminAuthorization((current) => ({ ...current, status: "authorized" }));
                  })();
                }}
              >
                <Text style={[styles.btnText, { color: t.accentTextOn }]}>Unlock Settings</Text>
              </TouchableOpacity>
            </>
          ) : null}
          <TouchableOpacity
            style={[styles.btn, { marginTop: 12, borderColor: t.cardBorder }]}
            onPress={() => router.replace(adminReturnRoute as any)}
          >
            <Text style={[styles.btnText, { color: t.text }]}>Return Home</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (adminScopeLoading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: t.appBg }}>
        <Text style={{ color: t.text, fontWeight: "900" }}>Loading library settings...</Text>
      </View>
    );
  }

  if (adminScopeLoadError) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: t.appBg, padding: 24 }}>
        <Text style={{ color: t.danger, fontWeight: "900", textAlign: "center" }}>
          This library's saved settings could not be loaded. No changes were made.
        </Text>
        <TouchableOpacity
          style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg, marginTop: 16 }]}
          onPress={createNewLibrary}
        >
          <Text style={[styles.btnText, { color: t.text }]}>Create New Library</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.appBg }}>
    <View style={[styles.navigationHeader, { borderBottomColor: t.cardBorder }]}>
      <TouchableOpacity
        onPress={onClose}
        style={styles.closeButton}
        accessibilityRole="button"
        accessibilityLabel="Close Librarian Settings"
        testID="close-librarian-settings"
      >
        <Text style={[styles.closeButtonText, { color: t.muted }]}>Close</Text>
      </TouchableOpacity>
      <Text style={[styles.navigationTitle, { color: t.text }]}>Librarian Settings</Text>
    </View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
      <View style={[styles.wrap, { borderColor: t.cardBorder, backgroundColor: t.cardBg }]}>

        {/* Page header */}
        <View style={styles.pageHeader}>
          <View>
            <Text style={[styles.currentLibraryName, { color: t.text }]}>
              {String(config?.branding?.libraryName || config?.library?.name || "Create New Library")}
            </Text>
            {adminDraftScopeId !== ADMIN_CONFIG_DEFAULT_SCOPE ? (
              <Text style={[styles.currentLibraryId, { color: t.subtext }]}>ID: {adminDraftScopeId}</Text>
            ) : null}
            <Text style={[styles.sub, { color: t.subtext }]}>
              Configure your library's branding, content, and appearance.
            </Text>
          </View>
          <View style={styles.pageHeaderActions}>
            <TouchableOpacity
              style={[styles.btn, styles.headerActionButton, { borderColor: t.accentBorder, backgroundColor: t.inputBg }]}
              onPress={() => setSetupGuideVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Open Librarian Setup Guide"
              testID="open-librarian-setup-guide"
            >
              <Text style={[styles.btnText, { color: t.text }]}>Librarian Setup Guide</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, styles.headerActionButton, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
              onPress={() => {
                Alert.alert(
                  "Reset all settings?",
                  "This will restore the default library, theme, and recommendation settings, and clear imported collection data on this device.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Reset", style: "destructive", onPress: resetAllToDefaults },
                  ]
                );
              }}
              accessibilityRole="button"
              accessibilityLabel="Reset all settings to defaults"
            >
              <Text style={[styles.btnText, { color: t.text }]}>Reset to Defaults</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnPrimary, styles.headerActionButton, { borderColor: t.accentBorder, backgroundColor: t.accent }]}
              onPress={onSaveAndReturn}
              accessibilityRole="button"
              accessibilityLabel="Save and return to home"
              testID="save-return-button"
            >
              <Text style={[styles.btnText, { color: t.accentTextOn }]}>Save & Return</Text>
            </TouchableOpacity>
            {saveStatus === "error" ? (
              <View style={[styles.badge, { borderColor: t.danger }]}>
                <Text style={{ color: t.danger, fontSize: 11, fontWeight: "900" }}>Save failed</Text>
                {saveErrorDetails ? (
                  <Text style={{ color: t.danger, fontSize: 10, marginTop: 4 }}>
                    {`code=${saveErrorDetails.appErrorCode || "unknown"} corr=${saveErrorDetails.correlationId}`}
                  </Text>
                ) : null}
              </View>
            ) : isDirty ? (
              <View style={[styles.badge, { borderColor: t.accent }]}>
                <Text style={{ color: t.accent, fontSize: 11, fontWeight: "900" }}>Unsaved changes</Text>
              </View>
            ) : saveStatus === "saved" ? (
              <View style={[styles.badge, { borderColor: t.success }]}>
                <Text style={{ color: t.success, fontSize: 11, fontWeight: "900" }}>{"Saved \u2713"}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <Divider />

        <View style={styles.librarySelector}>
          <Text style={[styles.label, { color: t.muted }]}>Admin Library</Text>
          <View style={styles.librarySelectorButtons}>
            <TouchableOpacity
              style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
              onPress={createNewLibrary}
              accessibilityLabel="Create New Library"
            >
              <Text style={[styles.btnText, { color: t.text }]}>Create New Library</Text>
            </TouchableOpacity>
            {adminLibraries.map((savedLibrary) => (
              <TouchableOpacity
                key={savedLibrary.libraryId}
                style={[
                  styles.btn,
                  { borderColor: t.cardBorder, backgroundColor: t.inputBg },
                  savedLibrary.libraryId === adminDraftScopeId ? { borderColor: t.accent, borderWidth: 2 } : undefined,
                ]}
                onPress={() => switchAdminLibrary(savedLibrary)}
                accessibilityLabel={`Manage ${savedLibrary.libraryName}`}
              >
                <Text style={[styles.btnText, { color: t.text }]}>{savedLibrary.libraryName}</Text>
                <Text style={[styles.librarySelectorId, { color: t.subtext }]}>{savedLibrary.libraryId}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <Divider />

        {previewAcceptanceHarnessVisible ? (
          <>
            <SectionTitle>Preview Acceptance Harness</SectionTitle>
            <Note>
              Preview-only setup for manual acceptance on Vercel preview URLs. This never changes
              production defaults.
            </Note>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
              <TouchableOpacity
                style={[styles.btnPrimary, { borderColor: t.accentBorder, backgroundColor: t.accent }]}
                onPress={preparePreviewAcceptancePin}
              >
                <Text style={[styles.btnText, { color: t.accentTextOn }]}>
                  Prepare Admin PIN challenge ({PREVIEW_ACCEPTANCE_PIN})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
                onPress={() => applyPreviewAcceptanceMode("fixtures")}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Use dashboard fixtures</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
                onPress={() => applyPreviewAcceptanceMode("live")}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Use live dashboard data</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
                onPress={() => applyPreviewAcceptanceMode("failure")}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Force dashboard unavailable</Text>
              </TouchableOpacity>
            </View>
            <Text style={[styles.note, styles.previewAcceptanceNote, { color: t.success }]}>
              Current dashboard mode: {previewAcceptanceMode}. Use the normal Save controls after
              preparing the PIN challenge so the unlock flow is persisted in browser storage.
            </Text>
            <Divider />
          </>
        ) : null}

        {/* ── A. Library Identity ── */}
        <SectionTitle>A. Library Identity</SectionTitle>

        <Text style={[styles.label, { color: t.muted }]}>Library name</Text>
        <TextInput
          style={[styles.input, { backgroundColor: t.inputBg, borderColor: t.inputBorder, color: t.text }]}
          value={String(config?.branding?.libraryName || "")}
          onChangeText={(v) => setPath(["branding", "libraryName"], v)}
          placeholder="Your library's name"
          placeholderTextColor="#7a8aa0"
        />
        <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>Library ID</Text>
        <TextInput
          style={[styles.input, { backgroundColor: t.inputBg, borderColor: t.inputBorder, color: t.text }]}
          value={String(config?.library?.id || config?.branding?.libraryId || "")}
          onChangeText={(v) => {
            const nextId = normalizeLibraryId(v);
            setPath(["library", "id"], nextId);
            setPath(["branding", "libraryId"], nextId);
          }}
          placeholder="e.g. yvhs"
          placeholderTextColor="#7a8aa0"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Note color={libraryIdValidation.valid ? t.subtext : t.danger}>
          {libraryIdValidation.valid
            ? `New Library IDs must be at least ${MIN_NEW_LIBRARY_ID_LENGTH} characters. Existing short IDs remain supported.`
            : libraryIdValidation.message}
        </Note>

        <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>Library logo</Text>
        <View style={styles.logoRow}>
          <View style={[styles.logoPreview, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}>
            {config?.branding?.logoDataUrl ? (
              <Image
                source={{ uri: config.branding.logoDataUrl }}
                style={{ width: "100%", height: "100%" }}
                resizeMode="contain"
              />
            ) : (
              <Text style={{ color: t.muted, fontWeight: "700" }}>No logo</Text>
            )}
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.accentBorder, backgroundColor: t.inputBg }]}
                onPress={onUploadLogoWeb}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Upload logo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
                onPress={onRemoveLogo}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Remove logo</Text>
              </TouchableOpacity>
            </View>
            <Note>Accepted: PNG, JPG, SVG. Logo appears in the app header.</Note>
          </View>
        </View>

        <Divider />

        {/* ── B. Appearance ── */}
        <SectionTitle>B. Appearance</SectionTitle>
        <Note>Finish choosing the color, then select Save Changes or Save & Return.</Note>

        <PatronColorPickerField
          label="Main Color"
          value={mainColorHex}
          onChange={(hex) => {
            setMainColorHex(hex);
            if (autoFontColor) setFontColorHex(autoChooseFontColor(hex));
          }}
          testID="color-picker-main"
        />

        <PatronColorPickerField
          label="Highlight Color"
          value={highlightColorHex}
          onChange={setHighlightColorHex}
          testID="color-picker-highlight"
        />

        <View style={[styles.rowBetween, { marginBottom: 8 }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={[styles.label, { color: t.muted }]}>Auto Font Color</Text>
            <Note>
              Automatically chooses black or white for text legibility on the header background.
              Governs the library name and banner text color.
            </Note>
          </View>
          <Switch
            value={autoFontColor}
            onValueChange={(v) => {
              setAutoFontColor(v);
              if (v) setFontColorHex(autoChooseFontColor(mainColorHex));
            }}
          />
        </View>

        {!autoFontColor ? (
          <PatronColorPickerField
            label="Font Color"
            value={fontColorHex}
            onChange={setFontColorHex}
            testID="color-picker-font"
          />
        ) : null}

        {/* Theme utility buttons */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4, marginBottom: 14 }}>
          <TouchableOpacity
            style={[styles.utilBtn, { borderColor: t.cardBorder }]}
            onPress={resetThemeToDefault}
          >
            <Text style={[styles.utilBtnText, { color: t.subtext }]}>Reset Theme to Default</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.utilBtn, { borderColor: t.cardBorder }]}
            onPress={copyMainToHighlight}
          >
            <Text style={[styles.utilBtnText, { color: t.subtext }]}>{"Copy Main \u2192 Highlight"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.utilBtn, { borderColor: t.cardBorder }]}
            onPress={copyHighlightToMain}
          >
            <Text style={[styles.utilBtnText, { color: t.subtext }]}>{"Copy Highlight \u2192 Main"}</Text>
          </TouchableOpacity>
        </View>

        {/* Live preview */}
        <Text style={[styles.label, { color: t.muted, marginBottom: 6 }]}>Live Preview</Text>
        <Note>Updates immediately from your draft selections. Not saved until you click Save Changes.</Note>
        <View style={{ marginTop: 12, marginBottom: 4 }}>
          <ThemePreviewPanel
            mainColor={mainColorHex}
            highlightColor={highlightColorHex}
            fontColor={autoFontColor ? autoChooseFontColor(mainColorHex) : fontColorHex}
            libraryName={libraryName || "Your Library"}
          />
        </View>

        <Divider />

        {/* ── C. Reader Experience ── */}
        <SectionTitle>C. Reader Experience</SectionTitle>

        <Text style={[styles.label, { color: t.muted, marginBottom: 6 }]}>Age Groups</Text>
        <Note>Enable the reading levels available at your library.</Note>
        <View style={{ gap: 10, marginTop: 10 }}>
          {(["k2", "36", "ms_hs", "adult"] as DeckKey[]).map((dk) => {
            const enabled = !!(config?.enabledDecks?.[dk] ?? config?.decks?.enabled?.[dk]);
            return (
              <View key={dk} style={styles.rowBetween}>
                <Text style={{ color: t.text, fontWeight: "700" }}>{deckLabel(dk)}</Text>
                <Switch value={enabled} onValueChange={() => togglePathBool(["enabledDecks", dk])} />
              </View>
            );
          })}
        </View>

        <Text style={[styles.label, { color: t.muted, marginTop: 18, marginBottom: 6 }]}>Swipe Categories</Text>
        <Note>Control which types of media appear in patron preference swiping.</Note>
        <View style={{ gap: 10, marginTop: 10 }}>
          {(["books", "movies", "tv", "games", "youtube", "anime", "podcasts"] as SwipeCategoryKey[]).map((k) => {
            const enabled = !!(config?.swipe?.categories?.[k] ?? DEFAULT_SWIPE_CATEGORIES[k]);
            return (
              <View key={k} style={styles.rowBetween}>
                <Text style={{ color: t.text, fontWeight: "700" }}>{swipeCategoryLabel(k)}</Text>
                <Switch value={enabled} onValueChange={() => toggleSwipeCategory(k)} />
              </View>
            );
          })}
        </View>

        <Divider />

        {/* ── D. Recommendation Sources ── */}
        <SectionTitle>D. Recommendation Sources</SectionTitle>
        <Note>Enable one or more external sources for book and media recommendations.</Note>

        <View style={{ gap: 10, marginTop: 10 }}>
          {(["googleBooks", "openLibrary", "kitsu", "gcd", "nyt"] as RecommendationSourceToggleKey[]).map(
            (sourceKey) => {
              const enabled = Boolean(config?.recommendations?.sourceEnabled?.[sourceKey]);
              return (
                <View key={sourceKey} style={styles.rowBetween}>
                  <Text style={{ color: t.text, fontWeight: "700" }}>{sourceLabel(sourceKey)}</Text>
                  <Switch
                    value={enabled}
                    onValueChange={(next) => {
                      setConfig((prev: any) => {
                        const n = deepClone(prev);
                        syncSchema(n);
                        n.recommendations.sourceEnabled[sourceKey] = next;
                        if (next) n.recommendations.sourceEnabled.localLibrary = false;
                        return n;
                      });
                    }}
                  />
                </View>
              );
            }
          )}
        </View>

        {noSourceEnabled && !localLibraryEnabled ? (
          <Note color={t.danger}>
            All recommendation sources are off. Enable at least one source or activate Local Collection below.
          </Note>
        ) : null}

        {SHOW_ADULT_KITSU_DEBUG_CONTROLS ? (
          <View style={[styles.rowBetween, { marginTop: 14 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ color: t.text, fontWeight: "700" }}>Force Adult Kitsu query: dystopian</Text>
              <Note>Debug validation only. Applies when Adult deck has Kitsu as sole source.</Note>
            </View>
            <Switch
              value={adultKitsuOnlyForceQueryForValidation === "dystopian"}
              onValueChange={(next) =>
                setPath(
                  ["recommendations", "adultKitsuOnlyForceQueryForValidation"],
                  next ? "dystopian" : ""
                )
              }
            />
          </View>
        ) : null}

        <Divider />

        {/* ── E. Local Collection ── */}
        <SectionTitle>E. Local Collection</SectionTitle>

        <View style={[styles.infoCard, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}>
          <Text style={{ color: t.text, fontWeight: "700", marginBottom: 4 }}>Library Age-Band Designation</Text>
          <Text style={{ color: t.subtext, fontSize: 13, marginBottom: 8 }}>
            Choose a designated age band only if the entire verified local collection has been intentionally curated for that audience. Other ages and external providers keep standard safeguards.
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Library Age-Band Designation" testID="library-age-band-designation">
            {LIBRARY_AGE_BAND_OPTIONS.map(option => {
              const checked = config.library?.ageBandDesignation === option.value;
              return (
                <TouchableOpacity key={option.value} accessibilityRole="radio" aria-checked={checked}
                  disabled={!namedLibraryScope(resolveLibraryId(config))}
                  accessibilityState={{ checked, disabled: !namedLibraryScope(resolveLibraryId(config)) }}
                  onPress={() => setPath(["library", "ageBandDesignation"], option.value)}
                  style={{ paddingVertical: 10, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, marginBottom: 5, borderColor: checked ? t.accent : t.cardBorder }}>
                  <Text style={{ color: t.text, fontWeight: checked ? "700" : "400" }}>
                    {checked ? "● " : "○ "}{option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={[styles.infoCard, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}>
          {collectionAttemptHealth?.status === "failed" ? (
            <View style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 8, padding: 10, marginBottom: 10 }}>
              <Text style={{ color: t.danger, fontWeight: "800", marginBottom: 3 }}>Latest upload needs attention</Text>
              <Text style={{ color: t.subtext, fontSize: 12, lineHeight: 18 }}>
                {collectionAttemptHealth.failures.join(" ")} The active collection summary below is kept separate from this failed attempt.
              </Text>
            </View>
          ) : null}
          <Text style={{ color: t.text, fontWeight: "700", marginBottom: 4 }}>
            {collectionHealth
              ? collectionHealth.status === "ready"
                ? `Collection ready: ${collectionHealth.metrics.usableTitles.toLocaleString()} titles imported`
                : collectionHealth.status === "ready_with_warnings"
                  ? `Collection ready with warnings: ${collectionHealth.metrics.usableTitles.toLocaleString()} titles imported`
                  : "Collection needs attention"
              : uploadedCollectionCount > 0
                ? `${uploadedCollectionCount.toLocaleString()} titles imported`
                : "No collection imported"}
          </Text>
          {collectionVersion ? (
            <Text style={{ color: t.subtext, fontSize: 12, marginBottom: 6 }}>
              Current collection: {collectionVersion.importedCount.toLocaleString()} titles · uploaded{" "}
              {new Date(collectionVersion.uploadedAt).toLocaleDateString()} · import v2
            </Text>
          ) : null}
          {collectionHealth ? (
            <>
              <Text style={{ color: t.subtext, fontSize: 13, marginBottom: 4 }}>
                {coveragePercent(collectionHealth.metrics.descriptionsPresent, collectionHealth.metrics.usableTitles)} descriptions ·{" "}
                {coveragePercent(collectionHealth.metrics.coversResolvable, collectionHealth.metrics.usableTitles)} covers ·{" "}
                {coveragePercent(collectionHealth.metrics.authorsPresent, collectionHealth.metrics.usableTitles)} authors
              </Text>
              <Text style={{
                color: collectionHealth.status === "failed" ? t.danger : collectionHealth.warnings.length ? t.accent : t.success,
                fontSize: 12,
                fontWeight: "700",
                marginBottom: 6,
              }}>
                {collectionHealth.failures.length
                  ? collectionHealth.failures.join(" ")
                  : collectionHealth.metrics.rejectedRecords > 0
                    ? `${collectionHealth.metrics.rejectedRecords.toLocaleString()} records need attention`
                    : "No rejected records"}
                {" · "}Storage: {collectionHealth.publishStatus.replace(/_/g, " ")}
              </Text>
              <TouchableOpacity
                onPress={() => setCollectionHealthDetailsVisible((current) => !current)}
                accessibilityRole="button"
                accessibilityLabel="Toggle collection import health details"
              >
                <Text style={{ color: t.accent, fontWeight: "800", fontSize: 12 }}>
                  {collectionHealthDetailsVisible ? "Hide import details" : "View import details"}
                </Text>
              </TouchableOpacity>
              {collectionHealthDetailsVisible ? (
                <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: t.cardBorder, paddingTop: 8 }}>
                  <Text style={{ color: t.subtext, fontSize: 12, lineHeight: 18 }}>
                    Source: {collectionVersion?.sourceFormat || "unknown"} · Records encountered: {collectionHealth.metrics.totalRecords.toLocaleString()} ·
                    Imported: {collectionHealth.metrics.importedRecords.toLocaleString()} · Rejected: {collectionHealth.metrics.rejectedRecords.toLocaleString()} ·
                    Duplicates: {collectionHealth.metrics.duplicateRecords.toLocaleString()} ({Math.round(collectionHealth.metrics.duplicateRate * 100)}%)
                  </Text>
                  <Text style={{ color: t.subtext, fontSize: 12, lineHeight: 18 }}>
                    ISBNs: {collectionHealth.metrics.usableIsbns.toLocaleString()} · Descriptions: {collectionHealth.metrics.descriptionsPresent.toLocaleString()} ·
                    Covers resolvable: {collectionHealth.metrics.coversResolvable.toLocaleString()} · Call numbers: {collectionHealth.metrics.callNumbersPresent.toLocaleString()} ·
                    Audience metadata: {collectionHealth.metrics.audienceMetadataPresent.toLocaleString()}
                  </Text>
                  <Text style={{ color: t.subtext, fontSize: 12, lineHeight: 18 }}>
                    Upload: {formatByteCount(collectionHealth.originalUploadBytes)} · Artifact: {formatByteCount(collectionHealth.artifactBytes)} ·
                    Compressed: {formatByteCount(collectionHealth.compressedArtifactBytes)} · Smoke sample: {collectionHealth.smokeTest?.sampleSize || 0}{" "}
                    ({collectionHealth.smokeTest?.passed ? "passed" : "needs attention"})
                  </Text>
                  {collectionHealth.warnings.map((warning) => (
                    <Text key={warning} style={{ color: t.accent, fontSize: 12, lineHeight: 18 }}>• {warning}</Text>
                  ))}
                  <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: t.cardBorder, paddingTop: 10 }}>
                    <Text style={{ color: t.text, fontWeight: "800", marginBottom: 3 }}>Rejected Records</Text>
                    {activeRejectedRecordsReport ? (
                      <>
                        <Text style={{ color: t.subtext, fontSize: 12, marginBottom: 8 }}>
                          {activeRejectedRecordsReport.rejectedCount.toLocaleString()} rejected record
                          {activeRejectedRecordsReport.rejectedCount === 1 ? "" : "s"} from artifact {activeRejectedRecordsReport.artifactId}
                        </Text>
                        {activeRejectedRecordsReport.records.length ? (
                          <>
                            <TouchableOpacity
                              style={[styles.btn, { alignSelf: "flex-start", borderColor: t.accentBorder, backgroundColor: t.inputBg, marginBottom: 8 }]}
                              onPress={onDownloadRejectedRecords}
                              accessibilityRole="button"
                              accessibilityLabel="Download Rejected Records CSV"
                            >
                              <Text style={[styles.btnText, { color: t.text }]}>Download Rejected Records CSV</Text>
                            </TouchableOpacity>
                            {visibleRejectedRecords.map((record) => {
                              const expanded = expandedRejectedRecordId === record.diagnosticId;
                              return (
                                <View
                                  key={record.diagnosticId}
                                  style={{ borderWidth: 1, borderColor: t.cardBorder, borderRadius: 8, padding: 9, marginBottom: 7 }}
                                >
                                  <TouchableOpacity
                                    onPress={() => setExpandedRejectedRecordId(expanded ? null : record.diagnosticId)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${expanded ? "Hide" : "Show"} details for ${record.title || record.sourceIdentifier}`}
                                  >
                                    <Text style={{ color: t.text, fontWeight: "700" }}>
                                      {record.title || "Untitled source record"}
                                    </Text>
                                    <Text style={{ color: t.subtext, fontSize: 12, marginTop: 2 }}>
                                      {[record.author, record.isbn, record.callNumber].filter(Boolean).join(" · ") || record.sourceIdentifier}
                                    </Text>
                                    <Text style={{ color: t.danger, fontSize: 12, fontWeight: "700", marginTop: 3 }}>
                                      {record.reasonLabel}
                                    </Text>
                                    <Text style={{ color: t.subtext, fontSize: 12, marginTop: 2 }}>
                                      {record.fixabilityLabel} · {record.sourceIdentifier}
                                    </Text>
                                  </TouchableOpacity>
                                  {expanded ? (
                                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.cardBorder }}>
                                      <Text style={{ color: t.subtext, fontSize: 12, lineHeight: 18 }}>
                                        Reason code: {record.reasonCode}{"\n"}
                                        Detail: {record.detail}{"\n"}
                                        Control number: {record.controlNumber || "Not available"}{"\n"}
                                        Source row: {record.sourceRowNumber || "Not available"}
                                      </Text>
                                      {record.rawDetails ? (
                                        <Text style={{ color: t.muted, fontSize: 11, lineHeight: 16, marginTop: 6 }}>
                                          Source fields: {Object.entries(record.rawDetails)
                                            .map(([key, value]) => `${key}: ${value || "(empty)"}`)
                                            .join(" · ")}
                                        </Text>
                                      ) : null}
                                    </View>
                                  ) : null}
                                </View>
                              );
                            })}
                            {!showAllRejectedRecords && activeRejectedRecordsReport.records.length > visibleRejectedRecords.length ? (
                              <TouchableOpacity
                                onPress={() => setShowAllRejectedRecords(true)}
                                accessibilityRole="button"
                                accessibilityLabel="Show all rejected records"
                              >
                                <Text style={{ color: t.accent, fontWeight: "800", fontSize: 12 }}>
                                  Show all {activeRejectedRecordsReport.records.length.toLocaleString()} rejected records
                                </Text>
                              </TouchableOpacity>
                            ) : null}
                          </>
                        ) : (
                          <Text style={{ color: t.success, fontSize: 12 }}>No records were rejected.</Text>
                        )}
                        {activeRejectedRecordsReport.duplicatesMerged > 0 ? (
                          <Text style={{ color: t.subtext, fontSize: 12, marginTop: 10 }}>
                            Duplicates merged: {activeRejectedRecordsReport.duplicatesMerged.toLocaleString()} (informational; not rejected)
                          </Text>
                        ) : null}
                      </>
                    ) : (
                      <Text style={{ color: t.subtext, fontSize: 12 }}>
                        No rejected-record report is available for this collection version.
                      </Text>
                    )}
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
          <Note>
            Upload a CSV or MARC export of your library's holdings. Local Collection recommends only
            from this library's imported titles and cannot run alongside external sources.
          </Note>
        </View>

        <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <TouchableOpacity
            style={[
              styles.btn,
              { borderColor: t.accentBorder, backgroundColor: t.inputBg },
              importStatus.phase !== 'idle' && importStatus.phase !== 'done' && importStatus.phase !== 'error'
                ? { opacity: 0.5 }
                : undefined,
            ]}
            onPress={onUploadCollectionWeb}
            disabled={importStatus.phase !== 'idle' && importStatus.phase !== 'done' && importStatus.phase !== 'error'}
          >
            <Text style={[styles.btnText, { color: t.text }]}>Upload Collection (CSV or MARC)</Text>
          </TouchableOpacity>
        </View>

        {importStatus.phase !== 'idle' && (
          <View style={{ marginTop: 10 }}>
            <View
              style={{
                height: 6,
                backgroundColor: t.cardBorder,
                borderRadius: 3,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 6,
                  width: `${importStatus.pct}%` as any,
                  backgroundColor:
                    importStatus.phase === 'error'
                      ? t.danger
                      : importStatus.phase === 'done'
                      ? t.accent
                      : t.accentBorder,
                  borderRadius: 3,
                }}
              />
            </View>
            <Text
              style={{
                color:
                  importStatus.phase === 'error'
                    ? t.danger
                    : importStatus.phase === 'done'
                    ? t.accent
                    : t.subtext,
                fontSize: 12,
                marginTop: 4,
              }}
            >
              {importStatus.label}
            </Text>
          </View>
        )}

        {localLibrarySupported ? (
          <View style={[styles.rowBetween, { marginTop: 16 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ color: t.text, fontWeight: "700" }}>
                Use Local Collection for recommendations
              </Text>
              <Note>
                When enabled, external sources are disabled and recommendations come only from your
                imported holdings.
              </Note>
            </View>
            <Switch
              value={localLibraryEnabled}
              onValueChange={(next) => {
                if (next) {
                  // Turning on: disable all external sources first
                  setConfig((prev: any) => {
                    const n = deepClone(prev);
                    syncSchema(n);
                    n.recommendations.sourceEnabled.googleBooks = false;
                    n.recommendations.sourceEnabled.openLibrary = false;
                    n.recommendations.sourceEnabled.kitsu = false;
                    n.recommendations.sourceEnabled.gcd = false;
                    n.recommendations.sourceEnabled.nyt = false;
                    n.recommendations.sourceEnabled.localLibrary = true;
                    return n;
                  });
                } else {
                  setPath(["recommendations", "sourceEnabled", "localLibrary"], false);
                }
              }}
            />
          </View>
        ) : null}

        <Divider />

        {/* ── F. Admin Security ── */}
        <SectionTitle>F. Admin Security</SectionTitle>
        <Note>
          Set a PIN to protect these settings from casual access. This does not affect patrons using
          the app in Guest mode.
        </Note>

        <View style={[styles.rowBetween, { marginTop: 12 }]}>
          <Text style={{ color: t.text, fontWeight: "700" }}>Enable Admin PIN</Text>
          <Switch value={adminPinEnabled} onValueChange={setAdminPinEnabled} />
        </View>

        {adminPinEnabled ? (
          <>
            <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>6-digit PIN</Text>
            {pinEditorVisible ? (
              <>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: t.inputBg, borderColor: t.inputBorder, color: t.text, maxWidth: 260 },
                  ]}
                  value={pinDraft}
                  onChangeText={(text) => {
                    setPinDraft(text.replace(/\D/g, "").slice(0, 6));
                    setPinStatus("idle");
                  }}
                  placeholder={adminPinSaved ? "Enter new PIN" : "123456"}
                  placeholderTextColor="#7a8aa0"
                  keyboardType="number-pad"
                  secureTextEntry
                  testID="admin-pin-input"
                />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                  <TouchableOpacity
                    style={[
                      styles.btn,
                      { borderColor: t.accentBorder, backgroundColor: t.inputBg },
                      pinSaveDisabled ? { opacity: 0.5 } : undefined,
                    ]}
                    onPress={onSavePin}
                    disabled={pinSaveDisabled}
                    accessibilityLabel="Save PIN"
                  >
                    <Text style={[styles.btnText, { color: t.text }]}>Save PIN</Text>
                  </TouchableOpacity>
                  {pinDraft.length > 0 && pinDraft.length !== 6 ? (
                    <Note color={t.danger}>PIN must be exactly 6 digits.</Note>
                  ) : adminPinSaved ? (
                    <Note>Previously saved PIN stays hidden. Enter a new 6-digit PIN to replace it.</Note>
                  ) : null}
                </View>
              </>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <Note color={t.success}>{pinStatus === "saved" ? "PIN saved" : "PIN is saved and hidden."}</Note>
                <TouchableOpacity
                  style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
                  onPress={onChangePin}
                  accessibilityLabel="Change PIN"
                >
                  <Text style={[styles.btnText, { color: t.text }]}>Change PIN</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        ) : null}

        <Divider />

        {/* ── G. Advanced (collapsible) ── */}
        <CollapsibleSection title="G. Advanced" defaultOpen={false} theme={t}>
          <View style={{ paddingTop: 8, gap: 4 }}>
            <Note>
              Library ID and hosted URL identify your configuration in the NovelIdeas network.
            </Note>
            <Text style={[styles.note, { color: t.subtext, marginTop: 8 }]}>
              {"Library ID: "}
              <Text style={{ fontWeight: "900", color: t.text }}>{libraryId}</Text>
            </Text>

            <Text style={[styles.label, { color: t.muted, marginTop: 14, marginBottom: 4 }]}>Hosted Library URL</Text>
            <View style={[styles.input, { backgroundColor: t.inputBg, borderColor: t.inputBorder, flexDirection: "row", alignItems: "center", paddingVertical: 10 }]}>
              <Text style={{ flex: 1, color: t.text, fontSize: 13, fontFamily: "monospace" }} selectable>{hostedConfigUrl}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.accentBorder, backgroundColor: t.inputBg }]}
                onPress={() => {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    navigator.clipboard.writeText(hostedConfigUrl).catch(() => {});
                  }
                }}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Copy URL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { borderColor: t.accentBorder, backgroundColor: t.inputBg }]}
                onPress={() => {
                  if (typeof window !== "undefined") {
                    window.open(hostedConfigUrl, "_blank", "noopener,noreferrer");
                  }
                }}
              >
                <Text style={[styles.btnText, { color: t.text }]}>Go To Library</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: t.cardBorder }]} />

            <Text style={[styles.label, { color: t.muted, marginBottom: 8 }]}>QR Export</Text>
            {qrTooBig ? (
              <Note color={t.danger}>QR payload is too large to render.</Note>
            ) : (
              <View style={{ alignItems: "flex-start", gap: 10 }}>
                <View style={{ padding: 14, backgroundColor: "#ffffff", borderRadius: 14 }}>
                  <QRCode value={qrPayload} size={200} />
                </View>
                <Note>Scan to open your library's hosted URL.</Note>
              </View>
            )}

            {SHOW_ADULT_KITSU_DEBUG_CONTROLS ? (
              <>
                <View style={[styles.divider, { backgroundColor: t.cardBorder }]} />
                <Text style={[styles.label, { color: t.muted, marginBottom: 6 }]}>Raw Config (JSON)</Text>
                <ScrollView horizontal style={{ maxHeight: 200 }}>
                  <Text style={{ fontFamily: "monospace", fontSize: 11, color: t.subtext }}>
                    {configText}
                  </Text>
                </ScrollView>
              </>
            ) : null}
          </View>
        </CollapsibleSection>

      </View>

    </ScrollView>

    {/* ── Sticky Save / Discard bar ── */}
    {showStickyBar ? (
      <View
        style={[styles.stickyBar, { backgroundColor: t.cardBg, borderTopColor: t.cardBorder }]}
        accessibilityLabel="Unsaved changes action bar"
      >
        {isDirty ? (
          <>
            <TouchableOpacity
              style={[styles.btnPrimary, { borderColor: t.accentBorder, backgroundColor: t.accent }]}
              onPress={onSave}
              accessibilityRole="button"
              accessibilityLabel="Save Changes"
            >
              <Text style={[styles.btnText, { color: t.accentTextOn }]}>Save Changes</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { borderColor: t.cardBorder, backgroundColor: t.inputBg }]}
              onPress={onDiscard}
              accessibilityRole="button"
              accessibilityLabel="Discard Changes"
            >
              <Text style={[styles.btnText, { color: t.text }]}>Discard Changes</Text>
            </TouchableOpacity>
            <Text style={{ color: t.subtext, fontSize: 11, marginLeft: 4 }}>
              You have unsaved changes.
            </Text>
          </>
        ) : saveStatus === "saved" ? (
          <Text style={{ color: t.success, fontSize: 13, fontWeight: "800" }}>{"Changes saved \u2713"}</Text>
        ) : null}
      </View>
    ) : null}
    <LibrarianSetupGuideModal
      visible={setupGuideVisible}
      onClose={() => setSetupGuideVisible(false)}
      colors={{
        background: t.appBg,
        card: t.cardBg,
        border: t.cardBorder,
        text: t.text,
        muted: t.subtext,
        accent: t.accent,
        accentText: t.accentTextOn,
      }}
    />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  wrap: {
    marginTop: 18,
    marginHorizontal: 14,
    borderWidth: 2,
    borderRadius: 18,
    padding: 20,
    maxWidth: 980,
    alignSelf: "center",
    width: "100%",
  },
  closeButton: {
    paddingVertical: 7,
    paddingRight: 12,
  },
  closeButtonText: {
    fontWeight: "800",
  },
  navigationHeader: {
    width: "100%",
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  navigationTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "900",
  },
  pageHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 14,
  },
  pageHeaderActions: {
    alignItems: "flex-end",
    gap: 10,
  },
  headerActionButton: {
    minWidth: 160,
    alignItems: "center",
  },
  h1: { fontSize: 22, fontWeight: "900" },
  currentLibraryName: { marginTop: 5, fontSize: 18, fontWeight: "900" },
  currentLibraryId: { marginTop: 2, fontSize: 12, fontWeight: "700" },
  sub: { marginTop: 6, fontSize: 13, lineHeight: 18, maxWidth: 620 },
  librarySelector: { gap: 6 },
  librarySelectorButtons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  librarySelectorId: { fontSize: 10, fontWeight: "700", marginTop: 2 },
  divider: { height: 1, marginVertical: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "900", marginBottom: 12 },
  label: { fontSize: 12, fontWeight: "800", marginBottom: 6 },
  note: { fontSize: 12, lineHeight: 18 },
  previewAcceptanceNote: { marginTop: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "700",
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  btn: { borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  btnPrimary: { borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  btnText: { fontSize: 12, fontWeight: "900" },
  utilBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  utilBtnText: { fontSize: 11, fontWeight: "800" },
  logoRow: {
    flexDirection: "row",
    gap: 14,
    marginTop: 10,
    alignItems: "flex-start",
    flexWrap: "wrap",
  },
  logoPreview: {
    width: 120,
    height: 120,
    borderWidth: 2,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  infoCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 10 },
  badge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  stickyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    flexWrap: "wrap",
  },
});
