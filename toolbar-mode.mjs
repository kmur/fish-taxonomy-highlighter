// Keep the native toolbar action and side panel configuration in agreement.
// The browser owns opening/closing the panel in response to toolbar clicks.
export const TOOLBAR_MODE = "toolbarMode";
export const normalizeToolbarMode = value => value === "popup" ? "popup" : "panel";
export async function applyToolbarMode(api, mode) {
  const panel = normalizeToolbarMode(mode) === "panel";
  if (panel) {
    await api.action.setPopup({popup:""});
    await api.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
  } else {
    await api.sidePanel.setPanelBehavior({openPanelOnActionClick:false});
    await api.action.setPopup({popup:"popup.html"});
  }
}
