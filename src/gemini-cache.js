// Gemini paths are encrypted in the extension's own database. The chat site
// does not receive the key or have access to this database.
const GEMINI_CACHE_PREFIX = 'nx-gemini-tree:'
const geminiEncoder = new TextEncoder()
const geminiDecoder = new TextDecoder()
let geminiDatabase
let geminiKey
let geminiQueue = Promise.resolve()

function runGeminiCache(operation) {
  const next = geminiQueue.then(operation)
  geminiQueue = next.catch(() => {})
  return next
}

function openGeminiDatabase() {
  if (geminiDatabase) return geminiDatabase
  geminiDatabase = new Promise((resolve, reject) => {
    const request = indexedDB.open('nodea-tree-local', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('keys')
      request.result.createObjectStore('gemini-paths')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    geminiDatabase = null
    throw error
  })
  return geminiDatabase
}

async function geminiStore(store, mode, operation) {
  const database = await openGeminiDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, mode)
    const request = operation(transaction.objectStore(store))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

async function getGeminiKey() {
  if (geminiKey) return geminiKey
  geminiKey = await geminiStore('keys', 'readonly', store => store.get('gemini'))
  if (!geminiKey) {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    await geminiStore('keys', 'readwrite', store => store.put(key, 'gemini'))
    geminiKey = key
  }
  return geminiKey
}

async function readGeminiPath(id) {
  const value = await geminiStore('gemini-paths', 'readonly', store => store.get(id))
  if (!value) return null
  const data = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: value.iv, additionalData: geminiEncoder.encode(id),
  }, await getGeminiKey(), value.data)
  return JSON.parse(geminiDecoder.decode(data))
}

async function writeGeminiPath(id, tree) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: geminiEncoder.encode(id),
  }, await getGeminiKey(), geminiEncoder.encode(JSON.stringify(tree)))
  await geminiStore('gemini-paths', 'readwrite', store => store.put({ iv, data }, id))
}

function mergeGeminiPaths(cached, live) {
  if (!cached) return live
  const nodes = new Map(cached.nodes.map(node => [node.id, node]))
  for (const node of live.nodes) nodes.set(node.id, node)
  return { ...live, nodes: Array.from(nodes.values()) }
}

async function importLegacyGeminiPath(id, tree) {
  if (tree?.id !== id || !Array.isArray(tree.nodes)) return
  const merged = mergeGeminiPaths(tree, await readGeminiPath(id) || tree)
  await writeGeminiPath(id, merged)
  // Retain the old copy until the encrypted replacement has been committed.
  await chrome.storage.local.remove(GEMINI_CACHE_PREFIX + id)
}

async function migrateGeminiPaths() {
  const values = await chrome.storage.local.get(null)
  for (const [key, tree] of Object.entries(values)) {
    if (key.startsWith(GEMINI_CACHE_PREFIX)) await importLegacyGeminiPath(key.slice(GEMINI_CACHE_PREFIX.length), tree)
  }
}

async function handleGeminiCache(message) {
  const id = message.id
  const legacyKey = GEMINI_CACHE_PREFIX + id
  const values = await chrome.storage.local.get(['nx_chat_access_v1', legacyKey])
  if (values.nx_chat_access_v1 !== true) return { ok: false }
  if (message.type === 'NX_GEMINI_CLEAR') {
    await geminiStore('gemini-paths', 'readwrite', store => store.delete(id))
    await chrome.storage.local.remove(legacyKey)
    return { ok: true }
  }
  const live = message.tree
  if (live?.id !== id || !Array.isArray(live.nodes) || !live.nodes.length) return { ok: false }
  if (values[legacyKey]) await importLegacyGeminiPath(id, values[legacyKey])
  const cached = await readGeminiPath(id)
  const tree = mergeGeminiPaths(cached, live)
  if (message.remember && (!cached || tree.nodes.length !== cached.nodes.length)) await writeGeminiPath(id, tree)
  return { ok: true, tree }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'NX_GEMINI_MERGE' && message?.type !== 'NX_GEMINI_CLEAR') return
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || typeof sender.url !== 'string') return
  const url = new URL(sender.url)
  if (url.origin !== 'https://gemini.google.com' || !message.id ||
      url.pathname.match(/\/app\/([\w-]+)/)?.[1] !== message.id) return
  runGeminiCache(() => handleGeminiCache(message)).then(respond, () => respond({ ok: false }))
  return true
})
