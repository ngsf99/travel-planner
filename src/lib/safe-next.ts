export const DEFAULT_AFTER_SIGN_IN = "/trips";

/** Only same-origin paths. Rejects absolute and protocol-relative URLs (`//host`, `/\host`). */
export function safeNext(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return value;
}
