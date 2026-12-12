// Single-site auto-scan opt-in from the side panel. Requests access only for
// the active tab's http(s) origin via the worker's existing `set-auto` flow.
export function siteOriginForUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    if (!parsed.hostname) return "";
    return `${parsed.protocol}//${parsed.hostname}/*`;
  } catch {
    return "";
  }
}

export function siteHostForUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.hostname || "";
  } catch {
    return "";
  }
}

export async function isSiteAutoEnabled(api, url) {
  const origin = siteOriginForUrl(url);
  if (!origin) return false;
  try {
    const stored = await api.storage.local.get(["autoSites", "pausedSites"]);
    const autoSites = Array.isArray(stored.autoSites) ? stored.autoSites : [];
    const pausedSites = Array.isArray(stored.pausedSites) ? stored.pausedSites : [];
    if (!autoSites.includes(origin) || pausedSites.includes(origin)) return false;
    return (await api.permissions.contains({ origins: [origin] })) === true;
  } catch {
    return false;
  }
}

// Call directly from the user's button click so Chrome's permission prompt runs
// synchronously inside the gesture before any async storage/worker calls.
export async function toggleSiteAutoFromClick(api, url, tabId, enabled) {
  const origin = siteOriginForUrl(url);
  if (!origin) return false;
  if (enabled) {
    const granted = await api.permissions.request({ origins: [origin] });
    if (granted !== true) return false;
  }
  const response = await api.runtime.sendMessage({
    type: "set-auto",
    origin,
    enabled: Boolean(enabled),
    tabId,
  });
  if (response?.error) throw new Error(response.error);
  return Boolean(enabled);
}
