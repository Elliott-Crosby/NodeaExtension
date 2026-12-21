// Nodea Tree — ChatGPT (chatgpt.com) data adapter.
//
// Same job as adapters/claude.js: turn whatever the host exposes into a flat
// list of nodes the renderer understands:
//
//   { id, parent_id, role: 'user'|'assistant', content, created_at }
//
// ChatGPT, like Claude, keeps a REAL branch tree in its backend — every prompt
// edit / response regeneration forks a sibling. The content script runs on the
// chatgpt.com origin, so it can read that tree with the user's own session:
//
//   1) GET /api/auth/session            → { accessToken }   (the bearer token)
//   2) GET /backend-api/conversation/ID → { mapping, current_node, title }
//
// `mapping` is a node graph: every entry is { id, message, parent, children }.
// We keep the user/assistant messages, drop system/tool/hidden ones, and
// re-link each kept node to its nearest kept ancestor so the alternating
// user→assistant tree survives the dropped nodes. This adapter is READ-only; the
// jump-to-node / fork write half lives in adapters/chatgpt-write.js (NX.write).
(function () {
  'use strict'
  const NX = (window.NX = window.NX || {})
  const ACCEPTED_PROMPT = '[data-accepted-prompt-id]'
  const FINAL_REPLY = '[data-local-conversation-final-assistant][data-turn-response]'
  const REPLY_ID = '[data-chatgpt-selection-message-id]'
  const CONVERSATION_ROOT = 'main [role="region"][aria-label="Conversation"], main [role="log"]'
  const OUTSIDE_TRANSCRIPT = 'aside, [role="complementary"], dialog, [role="dialog"], [aria-modal="true"], [hidden], [aria-hidden="true"], [data-testid*="file-preview"], [data-testid*="side-panel"]'
  const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

  // Conversation id from the URL. Handles chatgpt.com/c/<uuid>, the legacy
  // chat.openai.com/c/<uuid>, and GPT chats at /g/<gpt>/c/<uuid>.
  function conversationIdFromUrl() {
    const m = location.pathname.match(/\/c\/([0-9a-f-]{36})/i)
    return m ? m[1] : null
  }

  // Pull readable text out of a ChatGPT message regardless of content_type.
  function extractText(message) {
    const c = message && message.content
    if (!c) return ''
    if (Array.isArray(c.parts)) {
      const parts = c.parts
        .map((p) => {
          if (typeof p === 'string') return p
          if (p && typeof p.text === 'string') return p.text // multimodal part
          return ''
        })
        .filter(Boolean)
      if (parts.length) return parts.join('\n\n')
    }
    if (typeof c.text === 'string') return c.text // code / execution_output
    return ''
  }

  function displayContent(message) {
    const text = extractText(message).trim()
    if (text) return text
    const parts = message.content?.parts || []
    const hasMedia = Array.isArray(parts) && parts.some((part) =>
      part?.asset_pointer || /(?:image|audio|video|file)_/.test(part?.content_type || '')
    )
    if (message.metadata?.attachments?.length || hasMedia) {
      return roleOf(message) === 'user' ? 'Attachment' : 'Media reply'
    }
    return ''
  }

  // user / assistant only — system + tool messages are conversation plumbing.
  function roleOf(message) {
    const r = message && message.author && message.author.role
    if (r === 'user') return 'user'
    if (r === 'assistant') return 'assistant'
    return null
  }

  function isHidden(message) {
    return !!(message && message.metadata && message.metadata.is_visually_hidden_from_conversation)
  }

  // ChatGPT threads carry non-conversational user/assistant turns that still hold
  // text, and they must be dropped for two reasons: they render as garbage nodes,
  // and — worse — they sit BETWEEN a real user turn and its real answer, so
  // leaving them in re-parents the answer onto plumbing and breaks the
  // user→assistant pairing (the answer is lost, the thread looks empty/wrong).
  // The offenders, all observed live on chatgpt.com (2026-07-22):
  //   • content_type 'code'                → tool calls: a web `search("…")`
  //     query, or a `{"skipped_mainline":true}` control message
  //   • recipient !== 'all'                → message addressed to a tool
  //     (web / python / a tool namespace like "t2uay3k.sj1i4kz"), not the user
  //   • channel 'analysis' / 'commentary'  → reasoning-model scratch turns
  //   • *_editable_context / thoughts / …  → memory writes & internal context
  const NON_CONVO_CONTENT = new Set([
    'code',
    'user_editable_context',
    'model_editable_context',
    'thoughts',
    'reasoning_recap',
    'tether_quote',
    'tether_browsing_display',
    'system_error',
  ])
  function isConversational(message) {
    if (!roleOf(message) || isHidden(message)) return false
    const c = (message && message.content) || {}
    if (NON_CONVO_CONTENT.has(c.content_type)) return false
    if (message.recipient && message.recipient !== 'all') return false
    if (message.channel === 'analysis' || message.channel === 'commentary') return false
    return true
  }

  // Normalize a ChatGPT conversation payload → flat node list for the renderer.
  // Exposed as _normalize for the offline test harness.
  function normalize(convo, requestedId = conversationIdFromUrl()) {
    const mapping = (convo && convo.mapping) || {}

    // 1) Decide which mapping nodes we keep (real, visible user/assistant text).
    const kept = new Map()
    for (const id in mapping) {
      const entry = mapping[id]
      const msg = entry && entry.message
      if (!isConversational(msg)) continue
      const content = displayContent(msg)
      if (content) kept.set(id, content)
    }

    // 2) Re-link to the nearest kept ancestor so dropping system/tool/root nodes
    //    doesn't sever the tree (a first user message re-parents to null = root).
    function nearestKeptAncestor(id) {
      let cur = mapping[id] && mapping[id].parent
      const guard = new Set()
      while (cur && !guard.has(cur)) {
        guard.add(cur)
        if (kept.has(cur)) return cur
        cur = mapping[cur] && mapping[cur].parent
      }
      return null
    }

    const nodes = []
    kept.forEach((content, id) => {
      const msg = mapping[id].message
      nodes.push({
        id,
        parent_id: nearestKeptAncestor(id),
        role: roleOf(msg),
        content,
        created_at:
          typeof msg.create_time === 'number'
            ? new Date(msg.create_time * 1000).toISOString()
            : new Date(0).toISOString(),
      })
    })

    // 3) Active leaf: ChatGPT's current_node, re-linked if it isn't a kept node.
    let leaf = convo && convo.current_node
    if (leaf && !kept.has(leaf)) leaf = nearestKeptAncestor(leaf)

    return {
      id: convo?.conversation_id || requestedId,
      name: (convo && convo.title) || 'Conversation',
      nodes,
      currentLeaf: leaf || null,
    }
  }

  function nodeId(element, attribute) {
    const id = element?.getAttribute(attribute)
    return UUID.test(id || '') ? id : null
  }

  function transcriptRoot() {
    const transcript = [...document.querySelectorAll(CONVERSATION_ROOT)]
      .find(root => !root.closest(OUTSIDE_TRANSCRIPT))
    return transcript || document.querySelector('main')
  }

  function visibleTurns(transcript, id) {
    if (!transcript) return []
    return Array.from(transcript.querySelectorAll('[data-turn-key]'), (turn) => {
      const owner = turn.closest('[data-conversation-id]')?.getAttribute('data-conversation-id')
      if ((owner && owner !== id) || turn.closest(OUTSIDE_TRANSCRIPT)) return null
      const prompt = turn.querySelector(ACCEPTED_PROMPT)
      const reply = turn.querySelector(FINAL_REPLY)
      const userId = nodeId(prompt, 'data-accepted-prompt-id')
      const aiId = nodeId(reply?.querySelector(REPLY_ID), 'data-chatgpt-selection-message-id') ||
        nodeId(reply?.querySelector('[data-transcript-key]'), 'data-transcript-key')
      return {
        userId,
        userText: prompt?.querySelector('[data-user-message-bubble]')?.textContent.trim() || 'Attachment',
        aiId,
        aiText: reply?.querySelector('[data-response-body]')?.textContent.trim() || '',
      }
    }).filter((turn) => turn && (turn.userId || (turn.aiId && turn.aiText)))
  }

  // The new transcript virtualizes turns. Learn only from mounted, visible
  // prompts and final replies, while preserving the backend's branch history.
  let documentId = conversationIdFromUrl()
  let observedId = documentId
  const observed = new Map()
  function beginConversation(id) {
    if (observedId === id) return
    observedId = id
    documentId = null
    observed.clear()
  }

  function mergeVisible(id, fresh, previous) {
    beginConversation(id)
    const tree = fresh || previous
    const nodes = new Map(tree?.nodes.map((node) => [node.id, node]))
    const transcript = transcriptRoot()
    const owner = transcript?.closest('[data-conversation-id]')?.getAttribute('data-conversation-id')
    const known = fresh?.sourceIds || new Set(nodes.keys())
    // After in-page navigation, the URL can change before the host replaces
    // its transcript. Require an explicit owner or match each DOM turn by ID.
    const ownedByDocument = !owner && id === documentId
    const allowNewIds = owner === id || ownedByDocument
    const trustTranscript = owner === id || (ownedByDocument && !known.size)
    const turns = visibleTurns(transcript, id).filter((turn) =>
      trustTranscript || known.has(turn.userId) || known.has(turn.aiId) ||
      observed.has(turn.userId) || observed.has(turn.aiId)
    )
    if (!turns.length && !observed.size) return tree
    const apiLeaf = tree?.visibleOnly ? null : nodes.get(tree?.currentLeaf)
    let leaf = null
    let previousUser = null
    let previousReply = null
    let added = false

    function add(id, role, content, parent) {
      const earlier = observed.get(id)
      if (!allowNewIds && !known.has(id) && !earlier) return
      if (nodes.has(id) && (fresh || !earlier)) return
      const parentNode = nodes.get(parent) || observed.get(parent)
      const baseTime = Date.parse(parentNode?.created_at) || 0
      const node = { id, role, content, parent_id: parentNode?.id || earlier?.parent_id || null,
        created_at: earlier?.created_at || new Date(baseTime + 1).toISOString() }
      observed.set(id, node)
      if (nodes.has(id)) nodes.set(id, node)
    }
    for (const { userId, userText, aiId, aiText } of turns) {
      if (userId) {
        add(userId, 'user', userText, previousReply || previousUser)
        const user = nodes.get(userId)
        // If an omitted visible reply was skipped by normalization, insert it
        // between the two known adjacent prompts without changing other paths.
        if (user && previousReply && !nodes.has(previousReply) && user.parent_id === previousUser) {
          nodes.set(userId, { ...user, parent_id: previousReply })
        }
        leaf = userId
      }
      if (aiId && aiText) {
        add(aiId, 'assistant', aiText, userId)
        if (!apiLeaf && (nodes.has(aiId) || observed.has(aiId))) leaf = aiId
      }
      previousUser = userId
      previousReply = aiId && aiText ? aiId : null
    }
    for (const [id, node] of observed) {
      if (nodes.has(id)) {
        if (fresh) observed.delete(id)
        continue
      }
      added = true
      nodes.set(id, node)
    }
    if (!nodes.size) return tree
    const visibleLeaf = apiLeaf && turns.find((turn) => turn.userId === apiLeaf.id && turn.aiText && observed.has(turn.aiId))
    const currentLeaf = visibleLeaf?.aiId || apiLeaf?.id || leaf || Array.from(nodes.keys()).at(-1)
    return { id, nodes: [...nodes.values()], name: tree?.name || 'Conversation', currentLeaf,
      visibleOnly: !tree || tree.visibleOnly || added }
  }

  function messageElement(id) {
    if (!id) return null
    const transcript = transcriptRoot()
    if (!transcript) return null
    const key = CSS.escape(id)
    const candidates = transcript.querySelectorAll(`[data-message-author-role][data-message-id="${key}"],
      [data-accepted-prompt-id="${key}"], [data-turn-key="${key}"],
      ${FINAL_REPLY} :is([data-chatgpt-selection-message-id="${key}"], [data-transcript-key="${key}"])`)
    for (const element of candidates) {
      if (!element.closest(OUTSIDE_TRANSCRIPT)) return element.closest(FINAL_REPLY) || element
    }
    return null
  }

  // ── Session token (cached) ────────────────────────────────────────────────
  // The backend conversation endpoint needs a bearer token; /api/auth/session
  // mints it from the user's cookies. Cached until a 401 forces a refresh.
  let _token = null
  let retryAt = 0

  function checkRateLimit(response) {
    if (response.status !== 429) return
    const header = response.headers?.get('Retry-After')
    const seconds = Number(header)
    const requested = header && Number.isFinite(seconds)
      ? Date.now() + seconds * 1000
      : Date.parse(header)
    retryAt = Math.max(Date.now() + 60_000, requested || 0)
    throw new Error('ChatGPT temporarily rate limited')
  }

  async function getToken() {
    if (_token) return _token
    const res = await fetch('/api/auth/session', { credentials: 'include' })
    checkRateLimit(res)
    if (!res.ok) throw new Error('session ' + res.status)
    const json = await res.json().catch(() => null)
    if (!json || !json.accessToken) throw new Error('not signed in to ChatGPT')
    _token = json.accessToken
    return _token
  }

  async function fetchConversation(convId) {
    const doFetch = (token) =>
      fetch('/backend-api/conversation/' + convId, {
        credentials: 'include',
        headers: { Authorization: 'Bearer ' + token },
      })
    let res = await doFetch(await getToken())
    if (res.status === 401) {
      _token = null // stale token — mint a fresh one and retry once
      res = await doFetch(await getToken())
    }
    checkRateLimit(res)
    if (!res.ok) throw new Error('conversation fetch ' + res.status)
    return res.json()
  }

  function turnHeading(element) {
    return element.closest('[data-turn-key]')?.querySelector(ACCEPTED_PROMPT) || element
  }

  function highlightTurn(element) {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) element.animate([
      { boxShadow: 'inset 3px 0 #8b5cf6' },
      { boxShadow: 'inset 3px 0 transparent' },
    ], 900)
    return true
  }

  // ChatGPT unmounts distant turns. Narrow the scroll range using the
  // currently mounted message IDs, never the text of repeated prompts.
  async function revealNode(node, state, signal) {
    if (!node) return false
    const direct = messageElement(node.id)
    const transcript = transcriptRoot()
    const anchor = transcript?.querySelector('[data-turn-key], [data-accepted-prompt-id]')
    if (!anchor && direct) {
      direct.scrollIntoView({ behavior: 'instant', block: 'center' })
      return highlightTurn(direct)
    }
    const nodes = new Map(state.nodes.map(item => [item.id, item]))
    const order = new Map()
    let cursor = nodes.get(state.currentLeaf)
    while (cursor && !order.has(cursor.id)) {
      order.set(cursor.id, -order.size)
      cursor = nodes.get(cursor.parent_id)
    }
    if (!order.has(node.id) && state.visibleOnly) {
      order.clear()
      for (const { pair } of NX.pairTraversal(state.pairs).order) {
        order.set(pair.userNode.id, order.size)
        if (pair.aiNode) order.set(pair.aiNode.id, order.size)
      }
    }
    const target = order.get(node.id)
    if (target === undefined && !direct) return false
    const prompt = node.role === 'assistant' && nodes.get(node.parent_id)?.role === 'user' ? node.parent_id : null
    let scroller = anchor?.parentElement
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight &&
        /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement
    scroller ||= document.scrollingElement
    if (!scroller || !anchor) return false
    const start = scroller.scrollTop
    let low = 0
    let high = scroller.scrollHeight - scroller.clientHeight
    let lastHeight = scroller.scrollHeight
    let inViewOnLastPass = false
    let interrupted = false
    const stop = () => { interrupted = true }
    const conversation = state.convId
    const valid = () => !interrupted && !signal.aborted && scroller.isConnected && transcript.isConnected &&
      conversationIdFromUrl() === conversation
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('pointerdown', stop)
    try {
      for (let step = 0; step < 20 && valid(); step++) {
        const match = messageElement(node.id) || messageElement(prompt)
        if (match) {
          // Jump immediately inside the virtual list. A smooth scroll can
          // unmount the destination again while the list measures itself.
          const heading = turnHeading(match)
          const bounds = heading.getBoundingClientRect()
          const view = scroller.getBoundingClientRect()
          const inView = bounds.height > 0 && bounds.top >= Math.max(0, view.top) + 16 &&
            bounds.top < Math.min(window.innerHeight, view.bottom) - 28
          if (inView && inViewOnLastPass) return highlightTurn(heading)
          if (!inView) heading.scrollIntoView({ behavior: 'instant', block: 'center' })
          inViewOnLastPass = inView
          await new Promise(resolve => setTimeout(resolve, 130))
          continue
        }
        if (inViewOnLastPass) {
          low = 0
          high = scroller.scrollHeight - scroller.clientHeight
          lastHeight = scroller.scrollHeight
          inViewOnLastPass = false
        }
        if (target === undefined) break
        const mounted = [...transcript.querySelectorAll('[data-turn-key], [data-accepted-prompt-id]')]
          .filter(el => !el.closest(OUTSIDE_TRANSCRIPT))
          .map(el => order.get(el.dataset.acceptedPromptId || el.dataset.turnKey))
          .filter(Number.isFinite)
        if (mounted.length) {
          high += scroller.scrollHeight - lastHeight
          lastHeight = scroller.scrollHeight
          if (target < Math.min(...mounted)) high = scroller.scrollTop
          else if (target > Math.max(...mounted)) low = scroller.scrollTop
          else break
          if (high - low < 2) break
          scroller.scrollTo({ top: (low + high) / 2, behavior: 'instant' })
        }
        await new Promise(resolve => setTimeout(resolve, 90))
      }
      if (valid()) scroller.scrollTo({ top: start, behavior: 'instant' })
      return false
    } finally {
      window.removeEventListener('wheel', stop)
      window.removeEventListener('pointerdown', stop)
    }
  }

  NX.adapter = {
    host: 'chatgpt',
    source: 'chatgpt',
    displayName: 'ChatGPT',
    conversationIdFromUrl,
    revealNode,
    beginConversation,
    mergeVisible,
    clearObserved() { observed.clear() },
    _normalize: normalize, // test seam

    async fetchTree() {
      return this.fetchTreeById(conversationIdFromUrl())
    },

    async fetchTreeById(convId) {
      if (!convId || Date.now() < retryAt) return null
      const conversation = await fetchConversation(convId)
      if (conversation.conversation_id && conversation.conversation_id !== convId) return null
      const tree = normalize(conversation, convId)
      tree.sourceIds = new Set()
      for (const [id, entry] of Object.entries(conversation.mapping || {})) {
        tree.sourceIds.add(id)
        if (entry?.message?.id) tree.sourceIds.add(entry.message.id)
      }
      return tree
    },
  }
})()
