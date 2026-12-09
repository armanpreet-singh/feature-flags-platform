/**
 * Canonical loopback URL validation shared by runtime gating and the start
 * wrapper. Only HTTP(S) loopback origins may enable local stub delivery.
 */
export function getLoopbackWebHost(value) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.replace(/^\\[|\\]$/g, "");
    if (![ "http:", "https:" ].includes(parsed.protocol)) return null;
    if (hostname === "::1") return "::1";
    if (hostname === "localhost" || hostname === "127.0.0.1") return "127.0.0.1";
    return null;
  } catch {
    return null;
  }
}

export function isLoopbackWebOrigin(value) {
  return getLoopbackWebHost(value) !== null;
}
