/**
 * Canonical loopback URL validation shared by runtime gating and the start
 * wrapper. Only HTTP(S) loopback origins may enable local stub delivery.
 */
export function isLoopbackWebOrigin(value) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      ["localhost", "127.0.0.1", "::1"].includes(hostname)
    );
  } catch {
    return false;
  }
}
