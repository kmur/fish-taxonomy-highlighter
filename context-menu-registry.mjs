// Serialize installation and language changes. Chrome menu IDs persist across
// worker restarts, so creating an existing ID must never raise an unchecked
// runtime.lastError. All callback errors are read within the callback itself.
export function createContextMenuRegistry(chrome, menus, origins, i18n) {
  let queue = Promise.resolve();
  function serialize(work) {
    const next = queue.catch(() => {}).then(work);
    queue = next;
    return next;
  }
  function invoke(method, ...args) {
    return new Promise((resolve, reject) => {
      try {
        chrome.contextMenus[method](...args, () => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve();
        });
      } catch (error) {
        reject(error);
      }
    });
  }
  function properties(menu) {
    return {
      title: i18n.t(menu.title),
      contexts: ["selection"],
      ...(menu.lookup ? {} : {documentUrlPatterns: origins}),
    };
  }
  async function ensure(id, menu) {
    const props = properties(menu);
    // Prefer updating an existing registration. On a clean installation no
    // entry exists; create it, then recover if another registration won a race.
    try {
      await invoke("update", id, props);
    } catch {
      try {
        await invoke("create", {id, ...props});
      } catch (error) {
        if (!/duplicate id/i.test(error.message)) throw error;
        await invoke("update", id, props);
      }
    }
  }
  async function reconcile() {
    if (!chrome.contextMenus) return;
    for (const [id, menu] of Object.entries(menus)) await ensure(id, menu);
  }
  return {
    install: () => serialize(async () => {
      if (!chrome.contextMenus) return;
      await i18n.start();
      await reconcile();
    }),
    languageChanged: value => serialize(async () => {
      if (!chrome.contextMenus) return;
      await i18n.select(value);
      await reconcile();
    }),
  };
}
