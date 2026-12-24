import * as sdk from "@vercel/blob";
import { isHostedNonProduction, requirePreviewBlobScope } from "./blobStorageScope";

export { BlobNotFoundError } from "@vercel/blob";

function scoped<T extends { token?: string }>(options: T | undefined, targets: readonly string[] = []): T | undefined {
  const token = requirePreviewBlobScope(options?.token, targets);
  return token ? { ...options, token } as T : options;
}

export const get: typeof sdk.get = async (pathname, options) => {
  const verified = scoped(options, [pathname])!;
  return sdk.get(pathname, isHostedNonProduction() ? { ...verified, access: "private", useCache: false } : verified);
};
export const put: typeof sdk.put = async (pathname, body, options) => {
  const verified = scoped(options, [pathname])!;
  return sdk.put(pathname, body, isHostedNonProduction() ? { ...verified, access: "private" } : verified);
};
export const head: typeof sdk.head = async (pathname, options) =>
  sdk.head(pathname, scoped(options, [pathname]));
export const del: typeof sdk.del = async (pathnames, options) =>
  sdk.del(pathnames, scoped(options, Array.isArray(pathnames) ? pathnames : [pathnames]));
export function list<M extends "expanded" | "folded" | undefined = undefined>(options?: sdk.ListCommandOptions<M>) {
  return sdk.list<M>(scoped(options));
}
