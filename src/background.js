importScripts('gemini-cache.js')

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return
  chrome.tabs.sendMessage(tab.id, { type: 'NX_TOGGLE' }).catch(() => {})
})

function clearRetiredWebsiteData() {
  // Clear obsolete website credentials, pending uploads, and old diagnostics.
  // Leave saved conversation colors and Gemini paths in place.
  chrome.storage.local.remove(['nx_session', 'nx_import', 'nx-gemini-diagnostics']).catch((error) => {
    console.warn('[Nodea Tree] Could not clear retired website data:', error.message)
  })
}

chrome.runtime.onInstalled.addListener(clearRetiredWebsiteData)
chrome.runtime.onStartup.addListener(clearRetiredWebsiteData)

chrome.runtime.onInstalled.addListener(() => {
  runGeminiCache(migrateGeminiPaths).catch(() => {
    console.warn('[Nodea Tree] Gemini path migration will retry when the conversation opens.')
  })
})
