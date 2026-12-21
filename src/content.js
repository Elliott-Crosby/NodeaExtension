// Keep the panel in sync with the active chat and its local privacy preference.
(function () {
  'use strict'
  const NX = window.NX
  if (!NX || !NX.Panel || !NX.adapter) return

  const CONSENT_KEY = 'nx_chat_access_v1'
  let panel = null
  let consent = false
  let activeId = null
  let request = null
  let rendered = null

  function ensurePanel() {
    if (!panel) {
      panel = new NX.Panel()
      panel.setChatAccess(consent)
    }
    return panel
  }

  function syncRoute() {
    const id = NX.adapter.conversationIdFromUrl()
    if (id === activeId) return false
    activeId = id
    NX.adapter.beginConversation?.(id)
    request = null
    rendered = null
    if (panel) panel.setVisible(false)
    if (id) {
      const dock = ensurePanel()
      dock.update({ nodes: [], convId: id, convName: 'Conversation', currentLeaf: null })
      dock.setVisible(true)
    }
    return true
  }

  function sameTree(a, b) {
    return a && a.id === b.id && a.name === b.name && a.currentLeaf === b.currentLeaf && a.visibleOnly === b.visibleOnly &&
      a.nodes.length === b.nodes.length && a.nodes.every((node, index) => {
        const next = b.nodes[index]
        return node.id === next.id && node.parent_id === next.parent_id && node.role === next.role &&
          node.content === next.content && node.created_at === next.created_at
      })
  }

  async function refresh(force) {
    syncRoute()
    if (!consent || !activeId || (!force && document.hidden)) return
    if (!force && NX.adapter.host === 'chatgpt' && panel?.collapsed) return
    if (request) {
      if (force) request.refreshAgain = true
      return
    }
    const current = { id: activeId, refreshAgain: false }
    request = current
    try {
      const adapter = NX.adapter
      const fresh = await adapter.fetchTreeById(current.id).catch((error) => {
        if (!adapter.mergeVisible) throw error
        return null
      })
      if (current !== request || !consent || current.id !== adapter.conversationIdFromUrl()) return
      const tree = adapter.mergeVisible ? adapter.mergeVisible(current.id, fresh, rendered) : fresh
      if (!tree) return
      if (sameTree(rendered, tree)) return
      rendered = tree
      ensurePanel().update({
        nodes: tree.nodes,
        convId: current.id,
        convName: tree.name,
        currentLeaf: tree.currentLeaf,
        visibleOnly: tree.visibleOnly,
      })
    } catch (error) {
      if (current === request) console.debug('[Nodea Tree] Tree unavailable. Will retry:', error?.name || 'Error')
    } finally {
      if (current === request) {
        request = null
        if (current.refreshAgain) refresh(true)
      }
    }
  }

  function applyConsent(enabled) {
    if (consent === enabled) return
    consent = enabled
    request = null
    rendered = null
    NX.adapter.clearObserved?.()
    if (panel) panel.setChatAccess(consent)
    if (consent) refresh(true)
  }

  NX.requestRefresh = function () { refresh(true) }
  NX.setChatConsent = async function (enabled) {
    try {
      await chrome.storage.local.set({ [CONSENT_KEY]: enabled })
      applyConsent(enabled)
    } catch (_) {
      // Keep the previous preference if Chrome could not save the change.
    }
  }

  function start() {
    let consentChanged = false
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[CONSENT_KEY]) return
      consentChanged = true
      applyConsent(changes[CONSENT_KEY].newValue === true)
    })
    chrome.storage.local.get(CONSENT_KEY).then(function (values) {
      if (!consentChanged) applyConsent(values[CONSENT_KEY] === true)
    }).catch(() => {})
    chrome.runtime.onMessage.addListener(function (message) {
      if (message?.type !== 'NX_TOGGLE' || !NX.adapter.conversationIdFromUrl()) return
      syncRoute()
      ensurePanel().toggle()
    })

    syncRoute()
    refresh(true)
    // An isolated content script cannot observe every call to the page's history API.
    // Check only the URL between regular tree refreshes to catch client-side navigation.
    setInterval(function () { if (syncRoute()) refresh(true) }, 300)
    setInterval(function () { refresh(false) }, NX.adapter.host === 'chatgpt' ? 12000 : 4000)
    window.addEventListener('popstate', function () { refresh(true) })
    window.addEventListener('focus', function () { refresh(true) })
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
