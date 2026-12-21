// Nodea Tree for Claude — shared utilities, constants, and tree math.
// Ported verbatim from the live Nodea TreePanel so the extension's geometry and
// text generation match the app exactly. See src/app/app/TreePanel.tsx.
//
// All exports hang off the shared isolated-world namespace `window.NX`.
(function () {
  'use strict'
  const NX = (window.NX = window.NX || {})

  // ── Layout constants (verbatim from TreePanel) ────────────────────────────
  NX.C = {
    LAYOUT_W: 240,
    H_SPACING: 280,
    V_SPACING: 124,
    MIN_READABLE_SCALE: 0.65,
    NODE_W: 216,
    NODE_H: 88,
    NODE_H_EXPANDED: 132,
    NODE_H_FULL: 220,
    V_SPACING_FULL: 320,
    // At or below this zoom the cards are "far away": drop the body, show only
    // the (wrapping) title. Same box, just less inside it.
    TITLE_ONLY_SCALE: 0.55,
  }

  // ── Colour palette (node colors menu) ─────────────────────────────────────
  NX.PALETTE = [
    { id: 'default', label: 'Default', hex: '' },
    { id: 'red', label: 'Red', hex: '#ef4444' },
    { id: 'orange', label: 'Orange', hex: '#f97316' },
    { id: 'yellow', label: 'Yellow', hex: '#eab308' },
    { id: 'green', label: 'Green', hex: '#22c55e' },
    { id: 'blue', label: 'Blue', hex: '#3b82f6' },
    { id: 'indigo', label: 'Indigo', hex: '#6366f1' },
    { id: 'violet', label: 'Violet', hex: '#8b5cf6' },
  ]

  NX.getPairColor = function (colors, pair) {
    return colors[pair.id] ?? colors[pair.userNode.id] ?? colors[pair.aiNode?.id] ?? ''
  }

  // ── Title / summary generation (verbatim ports) ───────────────────────────
  const STOP_WORDS = new Set([
    'a', 'an', 'the', 'is', 'it', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'but',
    'this', 'that', 'what', 'how', 'why', 'can', 'you', 'me', 'i', 'my', 'do', 'be', 'are',
    'was', 'with', 'as', 'from', 'have', 'has', 'had', 'will', 'not', 'no', 'so', 'get',
    'if', 'then', 'please', 'just', 'let', 'know', 'tell', 'make', 'use', 'need',
  ])

  NX.generateTitle = function (userPrompt) {
    const clean = (userPrompt || '').replace(/[^\w\s]/g, ' ').toLowerCase()
    const words = clean.split(/\s+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    if (words.length >= 2) {
      return words.slice(0, 5).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    }
    const sentence = (userPrompt || '').split(/[.!?\n]/)[0].trim()
    if (sentence.length <= 50) return sentence || 'Untitled'
    return sentence.slice(0, 47) + '…'
  }

  NX.generateSummary = function (aiResponse) {
    const stripped = (aiResponse || '')
      .replace(/```[\s\S]*?```/g, '[code]')
      .replace(/`[^`]+`/g, (m) => m.slice(1, -1))
      .replace(/#{1,6}\s+/g, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^\s*[-*+>\d.]\s+/gm, '')
      .replace(/\n+/g, ' ')
      .trim()
    const firstSentence = (stripped.match(/^[^.!?]+[.!?]/) || [])[0]
    const out = (firstSentence || stripped).trim()
    return out.length > 120 ? out.slice(0, 117) + '…' : out
  }

  NX.stripMarkdownPlain = function (text) {
    return (text || '')
      .replace(/```[\s\S]*?```/g, '[code block]')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/#{1,6}\s+/g, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^\s*[-*+>]\s+/gm, '')
      .trim()
  }

  // ── Pair building ─────────────────────────────────────────────────────────
  // nodes: [{ id, parent_id, role: 'user'|'assistant', content, created_at }]
  NX.buildPairs = function (dbNodes) {
    const nodeMap = new Map(dbNodes.map((n) => [n.id, n]))
    const pairedUserIds = new Set()
    const consecutiveUsers = new Set()
    const promptForReply = new Map()
    for (const node of dbNodes) {
      const parent = nodeMap.get(node.parent_id)
      if (parent?.role !== 'user') continue
      if (node.role === 'assistant') pairedUserIds.add(parent.id)
      if (node.role === 'user') consecutiveUsers.add(parent.id)
    }

    function findPrompt(reply) {
      const path = new Set()
      let parent = reply
      while (parent?.role === 'assistant' && !path.has(parent.id) && !promptForReply.has(parent.id)) {
        path.add(parent.id)
        parent = nodeMap.get(parent.parent_id)
      }
      const prompt = parent?.role === 'user' ? parent : promptForReply.get(parent?.id)
      for (const id of path) promptForReply.set(id, prompt)
      return prompt
    }

    const timestamp = new Map(dbNodes.map((node) => [node.id, Date.parse(node.created_at) || 0]))
    return [...dbNodes].sort((a, b) => timestamp.get(a.id) - timestamp.get(b.id)).flatMap((node) => {
      const parent = nodeMap.get(node.parent_id)
      if (node.role === 'user') {
        if (pairedUserIds.has(node.id) && !consecutiveUsers.has(node.id)) return []
        return [{ id: node.id, userNode: node, aiNode: null, parentPairId: parent?.id || null }]
      }
      if (node.role !== 'assistant') return []
      const prompt = findPrompt(node)
      const parentPairId = parent?.role === 'user' && !consecutiveUsers.has(parent.id)
        ? nodeMap.get(parent.parent_id)?.id || null
        : parent?.id || null
      return [{
        id: node.id,
        userNode: prompt || { id: node.id, content: 'Assistant reply' },
        aiNode: node,
        parentPairId,
        assistantOnly: !prompt,
      }]
    })
  }

  NX.pairTraversal = function (pairs) {
    const ids = new Set(pairs.map(pair => pair.id))
    const children = new Map()
    for (const pair of pairs) {
      const parent = ids.has(pair.parentPairId) && pair.parentPairId !== pair.id ? pair.parentPairId : null
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(pair)
    }
    const pending = []
    const order = []
    const visited = new Set()
    function push(parent, depth) {
      const siblings = children.get(parent) || []
      for (let i = siblings.length - 1; i >= 0; i--) pending.push({ pair: siblings[i], depth })
    }
    push(null, 0)
    while (pending.length) {
      const item = pending.pop()
      if (visited.has(item.pair.id)) continue
      visited.add(item.pair.id)
      order.push(item)
      push(item.pair.id, item.depth + 1)
    }
    return { order, children }
  }

  NX.computePairLayout = function (pairs, vSpacing = NX.C.V_SPACING) {
    const { order, children } = NX.pairTraversal(pairs)
    const positions = new Map()
    let leafIdx = 0
    for (const { pair, depth } of order) {
      if (!children.has(pair.id)) positions.set(pair.id, { x: leafIdx++ * NX.C.H_SPACING, y: depth * vSpacing })
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const { pair, depth } = order[i]
      const siblings = children.get(pair.id)
      if (!siblings) continue
      const first = positions.get(siblings[0].id)
      const last = positions.get(siblings[siblings.length - 1].id)
      if (first && last) positions.set(pair.id, { x: (first.x + last.x) / 2, y: depth * vSpacing })
    }
    return positions
  }

  // ── Active path (verbatim port of getActivePairIds) ───────────────────────
  NX.getActivePairIds = function (pairs, selectedNodeId) {
    if (!selectedNodeId) return new Set()
    const pairMap = new Map(pairs.map((p) => [p.id, p]))
    const active = new Set()
    let cur = pairMap.get(selectedNodeId) || pairs.find((pair) => pair.userNode.id === selectedNodeId)
    while (cur && !active.has(cur.id)) {
      active.add(cur.id)
      cur = cur.parentPairId ? pairMap.get(cur.parentPairId) : undefined
    }
    return active
  }

  // ── Small DOM helper ──────────────────────────────────────────────────────
  NX.el = function (tag, style, props) {
    const node = document.createElement(tag)
    if (style) Object.assign(node.style, style)
    if (props) {
      for (const k in props) {
        if (k === 'text') node.textContent = props[k]
        else if (k === 'html') node.innerHTML = props[k]
        else if (k.startsWith('on') && typeof props[k] === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), props[k])
        } else if (k === 'title') node.title = props[k]
        else node.setAttribute(k, props[k])
      }
    }
    return node
  }

  NX.svgEl = function (tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k])
    return node
  }
})()
