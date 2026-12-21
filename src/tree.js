// Nodea Tree canvas and viewport.
(function () {
  'use strict'
  const NX = (window.NX = window.NX || {})
  const { C, el, svgEl } = NX

  // A TreeView owns one scrollable/zoomable canvas inside a host element.
  // state is supplied + mutated by panel.js (selectedNodeId, viewMode, colors…).
  function TreeView(host, state, callbacks) {
    this.host = host
    this.state = state
    this.cb = callbacks || {}

    this.resetView()
    this._drag = null

    this.container = el('div', {}, { class: 'nx-canvas' })
    this.host.appendChild(this.container)

    this.world = el('div', {}, { class: 'nx-world' })
    this.container.appendChild(this.world)

    this._bindPanZoom()
  }

  TreeView.prototype._applyTransform = function () {
    this.world.style.transform = `translate3d(${this.pan.x}px,${this.pan.y}px,0) scale(${this.scale})`
    this.world.classList.toggle('nx-zoomed-out', this.scale < C.TITLE_ONLY_SCALE)
  }

  TreeView.prototype._scheduleTransform = function () {
    if (this._frame) return
    this._frame = requestAnimationFrame(() => {
      this._frame = 0
      this._applyTransform()
    })
  }

  TreeView.prototype.resetView = function () {
    if (this._saveTimer) this._saveView()
    this.scale = 1
    this.pan = { x: 0, y: 0 }
    this._initialFitDone = false
    this._viewKey = 'nx-view:' + window.location.pathname
  }
  TreeView.prototype._saveView = function () {
    clearTimeout(this._saveTimer)
    this._saveTimer = 0
    try { localStorage.setItem(this._viewKey, JSON.stringify({ scale: this.scale, pan: this.pan })) } catch (_) {}
  }
  TreeView.prototype._loadView = function () {
    try {
      const saved = JSON.parse(localStorage.getItem(this._viewKey))
      if (Number.isFinite(saved?.scale) && saved.scale >= 0.25 && saved.scale <= 2.5 &&
          Number.isFinite(saved.pan?.x) && Number.isFinite(saved.pan?.y)) return saved
    } catch (_) {}
    return null
  }

  TreeView.prototype._bindPanZoom = function () {
    const self = this
    const c = this.container

    function isMouseWheel(e) {
      if (e.deltaMode !== 0) return true
      return e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY)
    }
    c.addEventListener(
      'wheel',
      function (e) {
        e.preventDefault()
        if (e.ctrlKey || isMouseWheel(e)) {
          const rect = c.getBoundingClientRect()
          const mx = e.clientX - rect.left
          const my = e.clientY - rect.top
          const f = e.deltaY < 0 ? 1.1 : 0.91
          const cur = self.scale
          const next = Math.max(0.25, Math.min(2.5, cur * f))
          const ratio = next / cur
          self.scale = next
          self.pan = { x: mx - ratio * (mx - self.pan.x), y: my - ratio * (my - self.pan.y) }
        } else {
          self.pan = { x: self.pan.x - e.deltaX, y: self.pan.y - e.deltaY }
        }
        self._scheduleTransform()
        clearTimeout(self._saveTimer)
        self._saveTimer = setTimeout(() => self._saveView(), 160)
      },
      { passive: false }
    )

    c.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary || e.button !== 0) return
      const t = e.target
      if (t.closest('[data-node]')) return
      c.style.cursor = 'grabbing'
      self._drag = { id: e.pointerId, mx: e.clientX, my: e.clientY, px: self.pan.x, py: self.pan.y }
      c.setPointerCapture(e.pointerId)
    })
    c.addEventListener('pointermove', function (e) {
      if (!self._drag || self._drag.id !== e.pointerId) return
      self.pan = {
        x: self._drag.px + (e.clientX - self._drag.mx),
        y: self._drag.py + (e.clientY - self._drag.my),
      }
      self._scheduleTransform()
    })
    function endDrag(event) {
      if (!self._drag || self._drag.id !== event.pointerId) return
      self._drag = null
      c.style.cursor = 'grab'
      self._saveView()
    }
    c.addEventListener('pointerup', endDrag)
    c.addEventListener('pointercancel', endDrag)
    c.addEventListener('lostpointercapture', endDrag)
  }

  // ── Derived geometry ──────────────────────────────────────────────────────
  TreeView.prototype._derive = function () {
    const pairs = this.state.pairs
    const viewMode = this.state.viewMode || 'tree'
    const vSpacing = viewMode === 'full' ? C.V_SPACING_FULL : C.V_SPACING
    if (this._geometry?.pairs !== pairs || this._geometry.vSpacing !== vSpacing) {
      this._geometry = { pairs, vSpacing, positions: NX.computePairLayout(pairs, vSpacing) }
    }
    const { positions } = this._geometry
    const active = NX.getActivePairIds(pairs, this.state.selectedNodeId)
    return { pairs, positions, active, viewMode, vSpacing }
  }

  // ── Fit the whole tree into view ──────────────────────────────────────────
  TreeView.prototype.fitView = function () {
    this._fitViewport(this._derive())
    this._applyTransform()
    this._saveView()
  }

  TreeView.prototype._fitViewport = function ({ positions, viewMode, active }) {
    if (positions.size === 0) return
    const cw = this.container.clientWidth
    const ch = this.container.clientHeight
    if (!cw || !ch) return
    const nodeHMax = viewMode === 'full' ? C.NODE_H_FULL : C.NODE_H
    let bx0 = Infinity
    let bx1 = 0
    let by0 = Infinity
    let by1 = 0
    for (const { x, y } of positions.values()) {
      bx0 = Math.min(bx0, x)
      bx1 = Math.max(bx1, x + C.LAYOUT_W)
      by0 = Math.min(by0, y)
      by1 = Math.max(by1, y + nodeHMax)
    }
    const bw = bx1 - bx0 + 28
    const bh = by1 - by0
    const sByW = cw / bw
    const sByH = (ch - 28) / (bh + 32)
    const floor = Math.min(1, (cw - 24) / C.LAYOUT_W)
    const s = Math.max(C.MIN_READABLE_SCALE, floor, Math.min(sByW, sByH, 1.1))
    this.scale = s
    const first = positions.get(active.values().next().value)
    const overflow = (bx1 - bx0) * s > cw - 12
    const anchorX = overflow ? (first?.x ?? bx0) + C.LAYOUT_W / 2 : (bx0 + bx1) / 2
    const selectedY = first ? ch * 0.72 - (first.y + nodeHMax / 2) * s : 56 - by0 * s
    this.pan = { x: cw / 2 - anchorX * s, y: Math.min(56 - by0 * s, selectedY) }
  }

  // ── Build one node card's inner content ────────────────────────────────────
  function nodeInner(pair, viewMode) {
    const full = viewMode === 'full'
    const title = full ? pair.userNode.content.trim() : NX.generateTitle(pair.userNode.content)
    const reply = pair.aiNode?.content || ''
    const summary = full ? NX.stripMarkdownPlain(reply) : NX.stripMarkdownPlain(reply.slice(0, 600)).replace(/\s+/g, ' ')
    const wrap = el('button', {}, { type: 'button', class: full ? 'nx-card-content nx-card-full' : 'nx-card-content' })
    wrap.appendChild(el('span', {}, { class: 'nx-card-title', text: title || 'Untitled' }))
    if (summary) wrap.appendChild(el('span', {}, { class: 'nx-card-summary', text: summary }))
    return wrap
  }

  function edgePath(edge, preview) {
    const { parent, child, from, to, nodeH } = edge
    const x1 = from.x + C.LAYOUT_W / 2
    const x2 = to.x + C.LAYOUT_W / 2
    const extra = C.NODE_H_EXPANDED - C.NODE_H
    const y1 = from.y + nodeH + (preview?.offsets.get(parent) ?? 0) +
      (preview?.id === parent && preview.direction > 0 ? extra : 0)
    const y2 = to.y + (preview?.offsets.get(child) ?? 0) -
      (preview?.id === child && preview.direction < 0 ? extra : 0)
    const mid = (y1 + y2) / 2
    return `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2}`
  }

  TreeView.prototype._setPreview = function (id) {
    const previous = this._preview
    if (previous?.id === id) return
    const card = this._cards.get(id)
    let preview
    if (card) {
      const extra = C.NODE_H_EXPANDED - C.NODE_H
      const top = this.pan.y + card.pos.y * this.scale
      const fitsBelow = top + C.NODE_H_EXPANDED * this.scale <= this.container.clientHeight
      const direction = !fitsBelow && top - extra * this.scale >= 46 ? -1 : 1
      const offsets = new Map()
      // Only move immediate neighbors whose horizontal footprint is close.
      const row = this._rows.get(card.pos.y + direction * C.V_SPACING) || []
      for (const neighbor of row) {
        if (Math.abs(neighbor.pos.x - card.pos.x) < C.NODE_W + 10) {
          offsets.set(neighbor.id, direction * (C.NODE_H_EXPANDED + 14 - C.V_SPACING))
        }
      }
      preview = { id, direction, offsets }
      card.element.classList.toggle('nx-expand-up', direction < 0)
    }
    this._cards.get(previous?.id)?.element.classList.remove('nx-expanded')
    card?.element.classList.add('nx-expanded')
    this._preview = preview

    const changedEdges = new Set()
    const changedCards = new Set([
      previous?.id, id, ...(previous?.offsets.keys() || []), ...(preview?.offsets.keys() || []),
    ])
    for (const changed of changedCards) {
      const record = this._cards.get(changed)
      if (!record) continue
      const offset = preview?.offsets.get(changed) || 0
      record.element.style.setProperty('--nx-node-offset', offset + 'px')
      for (const edge of record.edges) changedEdges.add(edge)
    }
    for (const edge of changedEdges) edge.element.style.d = `path("${edgePath(edge, preview)}")`
  }

  // ── Full render ───────────────────────────────────────────────────────────
  TreeView.prototype.render = function () {
    const self = this
    const geometry = this._derive()
    const { pairs, positions, active, viewMode } = geometry
    if (!this._initialFitDone && positions.size && this.container.clientWidth && this.container.clientHeight) {
      this._initialFitDone = true
      const saved = this._loadView()
      const height = viewMode === 'full' ? C.NODE_H_FULL : C.NODE_H
      const width = viewMode === 'full' ? C.LAYOUT_W : C.NODE_W
      const visible = saved && [...positions.values()].some(({ x, y }) => {
        const left = saved.pan.x + (x + (C.LAYOUT_W - width) / 2) * saved.scale
        const top = saved.pan.y + y * saved.scale
        return left < this.container.clientWidth && left + width * saved.scale > 0 &&
          top < this.container.clientHeight && top + height * saved.scale > 46
      })
      if (visible) {
        this.scale = saved.scale
        this.pan = saved.pan
      } else this._fitViewport(geometry)
    }
    this._applyTransform()
    const selection = this.state.selectedNodeId
    const previous = this._drawn
    if (previous?.pairs === pairs && previous.viewMode === viewMode &&
        previous.selection === selection && previous.colors === this.state.colors) return
    this._drawn = { pairs, viewMode, selection, colors: this.state.colors }
    const full = viewMode === 'full'
    const nodeW = full ? C.LAYOUT_W : C.NODE_W
    const nodeH = full ? C.NODE_H_FULL : C.NODE_H
    const nodeHMax = nodeH
    const colors = this.state.colors || {}
    const hovered = this._cards?.get(this._preview?.id)
    const hoveredId = hovered?.element.matches(':hover') ? hovered.id : null
    this._preview = null
    this._cards = new Map()
    this._rows = new Map()
    for (const [id, pos] of positions) {
      const record = { id, pos, edges: [] }
      this._cards.set(id, record)
      if (!this._rows.has(pos.y)) this._rows.set(pos.y, [])
      this._rows.get(pos.y).push(record)
    }

    // Canvas size
    let canvasW = 400
    let canvasH = 400
    for (const { x, y } of positions.values()) {
      canvasW = Math.max(canvasW, x + C.LAYOUT_W + 80)
      canvasH = Math.max(canvasH, y + nodeHMax + 80)
    }

    const contents = document.createDocumentFragment()

    // Edges
    const svg = svgEl('svg', { width: canvasW, height: canvasH })
    Object.assign(svg.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'visible' })
    for (const pair of pairs) {
      if (!pair.parentPairId) continue
      const p0 = positions.get(pair.parentPairId)
      const p1 = positions.get(pair.id)
      if (!p0 || !p1) continue
      const isActivePath = active.has(pair.id) && active.has(pair.parentPairId)
      const stroke = isActivePath ? 'var(--nx-accent)' : 'var(--nx-edge-color)'
      const sw = isActivePath ? 2 : 1.5
      const dash = isActivePath ? null : '4 3'
      const edge = { parent: pair.parentPairId, child: pair.id, from: p0, to: p1, nodeH }
      const path = svgEl('path', { class: 'nx-edge', d: edgePath(edge), fill: 'none' })
      edge.element = path
      this._cards.get(edge.parent).edges.push(edge)
      this._cards.get(edge.child).edges.push(edge)
      path.setAttribute('stroke', stroke)
      path.setAttribute('stroke-width', sw)
      path.setAttribute('stroke-linecap', 'round')
      if (dash) path.setAttribute('stroke-dasharray', dash)
      svg.appendChild(path)
    }
    contents.appendChild(svg)

    // Nodes
    for (const pair of pairs) {
      const pos = positions.get(pair.id)
      if (!pos) continue
      const isActive =
        pair.id === this.state.selectedNodeId ||
        pair.userNode.id === this.state.selectedNodeId ||
        (pair.aiNode && pair.aiNode.id === this.state.selectedNodeId)
      const isOnPath = active.has(pair.id)
      const isInactive = active.size > 0 && !isOnPath
      const color = NX.getPairColor(colors, pair)

      const borderCol = color || (isActive ? 'var(--nx-accent)' : 'var(--nx-panel-border)')
      const tint = color || (isActive ? 'var(--nx-accent)' : '')
      const bgCol = tint ? `color-mix(in srgb, ${tint} ${color ? 15 : 7}%, var(--nx-surface))` : 'var(--nx-card-fill)'
      const offsetX = pos.x + (C.LAYOUT_W - nodeW) / 2

      const outer = el('div', {
        position: 'absolute',
        left: offsetX + 'px',
        top: pos.y + 'px',
        width: nodeW + 'px',
        height: nodeH + 'px',
      }, { class: full ? 'nx-node' : 'nx-node nx-node-compact' })
      outer.style.setProperty('--nx-card-expanded', C.NODE_H_EXPANDED + 'px')
      outer.style.setProperty('--nx-card-opacity', isInactive ? '0.72' : '1')
      outer.setAttribute('data-node', 'true')
      this._cards.get(pair.id).element = outer

      const card = el('div', {
        background: bgCol,
        border: `1.5px solid ${borderCol}`,
        borderRadius: '10px',
        cursor: 'pointer',
        overflow: 'hidden',
        boxShadow: isActive ? `0 0 0 3px ${color ? `color-mix(in srgb, ${color} 22%, transparent)` : 'var(--nx-accent-bg)'}` : 'none',
      }, { class: 'nx-card', 'data-node-id': pair.id })
      card.setAttribute('data-node', 'true')
      card.appendChild(nodeInner(pair, viewMode))
      if (!full) {
        const dismiss = () => {
          if (outer.isConnected && this._preview?.id === pair.id && !outer.matches(':hover') && !outer.querySelector(':focus-visible')) {
            this._setPreview(null)
          }
        }
        outer.addEventListener('pointerenter', (event) => {
          if (event.pointerType !== 'touch') this._setPreview(pair.id)
        })
        outer.addEventListener('pointerleave', () => {
          if (outer.isConnected && this._preview?.id === pair.id && !outer.querySelector(':focus-visible')) this._setPreview(null)
        })
        outer.addEventListener('focusin', (event) => {
          if (event.target.matches(':focus-visible')) this._setPreview(pair.id)
        })
        outer.addEventListener('focusout', () => queueMicrotask(dismiss))
      }

      // hover affordance
      card.addEventListener('mouseenter', function () {
        if (!isActive) {
          card.style.borderColor = color || 'var(--nx-border-strong)'
          card.style.boxShadow = 'var(--nx-shadow-sm)'
        }
      })
      card.addEventListener('mouseleave', function () {
        card.style.borderColor = borderCol
        if (!isActive) card.style.boxShadow = 'none'
      })
      card.addEventListener('click', function () {
        self.cb.onSelect && self.cb.onSelect(pair.aiNode ? pair.aiNode.id : pair.userNode.id, pair)
      })

      // color ⋯ button
      const dotsBtn = el('button', {
        position: 'absolute',
        top: '4px',
        right: '4px',
        background: 'var(--nx-modal-bg)',
        border: '1px solid var(--nx-border)',
        cursor: 'pointer',
        color: 'var(--nx-text-muted)',
        padding: '2px 3px',
        borderRadius: '5px',
        lineHeight: '0',
      }, {
        class: 'nx-card-menu',
        type: 'button',
        title: 'Node color',
        html:
          '<svg width="10" height="10" viewBox="0 0 12 12" fill="none">' +
          '<circle cx="6" cy="2" r="1" fill="currentColor"/>' +
          '<circle cx="6" cy="6" r="1" fill="currentColor"/>' +
          '<circle cx="6" cy="10" r="1" fill="currentColor"/></svg>',
      })
      dotsBtn.setAttribute('data-node', 'true')
      dotsBtn.addEventListener('click', function (e) {
        e.stopPropagation()
        const r = dotsBtn.getBoundingClientRect()
        self.cb.onColorMenu && self.cb.onColorMenu(pair.id, r.left - 150, r.bottom + 6)
      })
      card.appendChild(dotsBtn)

      outer.appendChild(card)
      contents.appendChild(outer)
    }
    this.world.replaceChildren(contents)
    if (!full && hoveredId && this._cards.get(hoveredId)?.element.matches(':hover')) this._setPreview(hoveredId)
  }

  NX.TreeView = TreeView
})()
