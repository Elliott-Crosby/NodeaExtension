// Nodea Tree panel — header, conversation views, and color controls.
(function () {
  'use strict'
  const NX = (window.NX = window.NX || {})
  const { el } = NX

  // Use the active chat provider in branch prompts.
  function hostLabel() {
    return (NX.adapter && NX.adapter.displayName) || 'Claude'
  }
  // Branch-writing (jump-to-node, fork-from-node) needs a host write driver.
  // Without a driver the panel runs in visualization mode.
  function canWrite() {
    return !!NX.write
  }

  const DEFAULT_WIDTH = 272
  const MIN_WIDTH = 216
  const MAX_WIDTH = 720
  const COMPACT_WIDTH = 720
  const LAUNCHER_SIZE = 30
  const LAUNCHER_INSET = 12
  const LAUNCHER_HIDDEN_KEY = 'nx-launcher-hidden'
  const NATIVE_DIALOGS = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'
  const NAMED_PANELS = '[data-testid*="file-preview" i], [data-testid*="attachment-preview" i], [data-testid*="document-viewer" i], [data-testid*="canvas" i], [data-testid*="side-panel" i], [aria-label*="file preview" i], [aria-label*="canvas" i]'
  const RIGHT_PANELS = 'aside, [role="complementary"], ' + NAMED_PANELS
  const CHAT_SURFACE = 'main, [role="main"]'

  function viewport() {
    const view = window.visualViewport
    return view
      ? { x: view.offsetLeft, y: view.offsetTop, width: view.width, height: view.height }
      : { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value))
  }

  function launcherBounds() {
    const view = viewport()
    return {
      left: view.x + LAUNCHER_INSET,
      top: view.y + LAUNCHER_INSET,
      width: Math.max(0, view.width - LAUNCHER_SIZE - 2 * LAUNCHER_INSET),
      height: Math.max(0, view.height - LAUNCHER_SIZE - 2 * LAUNCHER_INSET),
    }
  }

  function loadPreference(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch (_) { return fallback }
  }

  function savePreference(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)) } catch (_) {}
  }

  // chrome.runtime.getURL throws "Extension context invalidated" when this
  // content script is the stale copy of a since-reloaded extension. The guard
  // for the function's existence isn't enough — the call itself throws — so wrap
  // it. Returns '' on failure; callers already treat '' as "no logo".
  function safeRuntimeURL(path) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL(path)
      }
    } catch (_) {}
    return ''
  }

  function icon(html, size) {
    size = size || 14
    return `<svg width="${size}" height="${size}" viewBox="0 0 14 14" fill="none">${html}</svg>`
  }
  const ICONS = {
    collapse: icon('<path d="M9 2l5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 2l5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.45"/>'),
    tree: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none"><rect x="4" y="0.5" width="4" height="3" rx="0.8" stroke="currentColor" stroke-width="1.1"/><rect x="0.5" y="8.5" width="3.5" height="3" rx="0.8" stroke="currentColor" stroke-width="1.1"/><rect x="8" y="8.5" width="3.5" height="3" rx="0.8" stroke="currentColor" stroke-width="1.1"/><line x1="6" y1="3.5" x2="6" y2="6.5" stroke="currentColor" stroke-width="1.1"/><line x1="6" y1="6.5" x2="2.25" y2="8.5" stroke="currentColor" stroke-width="1.1"/><line x1="6" y1="6.5" x2="9.75" y2="8.5" stroke="currentColor" stroke-width="1.1"/></svg>',
    outline: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none"><line x1="1" y1="3" x2="11" y2="3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><line x1="3" y1="6.5" x2="11" y2="6.5" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><line x1="5" y1="10" x2="11" y2="10" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
    full: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none"><rect x="4" y="0.5" width="4" height="4" rx="0.8" stroke="currentColor" stroke-width="1.1"/><line x1="4.8" y1="2" x2="7.2" y2="2" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><line x1="4.8" y1="3.2" x2="6.5" y2="3.2" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><rect x="0.5" y="7.5" width="4" height="4" rx="0.8" stroke="currentColor" stroke-width="1.1"/><line x1="1.3" y1="9" x2="3.7" y2="9" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><line x1="1.3" y1="10.2" x2="3" y2="10.2" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><rect x="7.5" y="7.5" width="4" height="4" rx="0.8" stroke="currentColor" stroke-width="1.1"/><line x1="8.3" y1="9" x2="10.7" y2="9" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><line x1="8.3" y1="10.2" x2="10" y2="10.2" stroke="currentColor" stroke-width="0.7" opacity="0.7"/><line x1="6" y1="4.5" x2="6" y2="6" stroke="currentColor" stroke-width="1.1"/><line x1="6" y1="6" x2="2.5" y2="7.5" stroke="currentColor" stroke-width="1.1"/><line x1="6" y1="6" x2="9.5" y2="7.5" stroke="currentColor" stroke-width="1.1"/></svg>',
    chevron: '<svg width="7" height="7" viewBox="0 0 8 8" fill="none"><path d="M1.5 3 4 5.5 6.5 3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg width="9" height="9" viewBox="0 0 10 10" fill="none"><path d="M1.5 5.5 4 8l4.5-6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  }
  const VIEW_MODES = [
    { id: 'tree',    label: 'Tree' },
    { id: 'outline', label: 'Outline' },
    { id: 'full',    label: 'Full' },
  ]

  function _loadPanelWidth() {
    try {
      const w = parseInt(localStorage.getItem('nx-panel-width'), 10)
      if (w >= MIN_WIDTH && w <= MAX_WIDTH) return w
    } catch (_) {}
    return DEFAULT_WIDTH
  }

  function Panel() {
    const self = this
    this.state = {
      nodes: [],
      pairs: [],
      selectedNodeId: null,
      viewMode: 'tree',
      colors: {},
      convId: null,
      convName: 'Conversation',
      currentLeaf: null,
    }
    this.collapsePreference = loadPreference('nx-panel-collapsed', null)
    this.collapsed = this.collapsePreference ?? (viewport().width < COMPACT_WIDTH)
    this.launcherHidden = loadPreference(LAUNCHER_HIDDEN_KEY, false) === true
    const position = loadPreference('nx-launcher-position', {})
    this.launcherPosition = {
      x: Number.isFinite(position.x) ? clamp(position.x, 0, 1) : 1,
      y: Number.isFinite(position.y) ? clamp(position.y, 0, 1) : 1,
    }
    this.width = _loadPanelWidth()

    // Root (own CSS-var scope so we never touch Claude's styles)
    this.root = el('div', {}, { id: 'nodea-ext-root' })
    this.root.className = 'nx-root'

    this.dock = el('div', { width: this.width + 'px' }, { class: 'nx-dock' })
    this.root.appendChild(this.dock)
    this._buildLauncher()

    this._buildResizeHandle()
    this._buildHeader()

    // Body host (canvas or outline gets swapped in here)
    this.body = el('div', { flex: '1', display: 'flex', flexDirection: 'column', minHeight: '0', position: 'relative' })
    this.dock.appendChild(this.body)

    this._buildArmBanner()
    this._buildGeminiFooter()
    this._buildColorMenu()
    this._installSendInterceptor()

    // Match the host's theme, including colors applied directly to the chat.
    this._themeMql = window.matchMedia('(prefers-color-scheme: dark)')
    this._themeMql.addEventListener('change', function () { self._applyTheme() })

    // Mount on <html>: the dock layout can turn body into the containing
    // block for fixed-position descendants (see there); the dock must stay
    // viewport-anchored, so it can't live inside that subtree.
    document.documentElement.appendChild(this.root)
    this._visible = true
    this._watchHostLayout()
    this._refreshHostLayout()
    this._renderBody()
  }

  // Hide the panel (and give the reclaimed space back) on pages that aren't a
  // conversation — leaving a stale tree pushing content around on /new or
  // settings pages read as "the extension overlaps things".
  Panel.prototype.setVisible = function (visible) {
    visible = !!visible
    if (this._visible === visible) return
    this._visible = visible
    this._refreshHostLayout()
  }

  Panel.prototype._applyTheme = function () {
    const de = document.documentElement
    const theme = de.className + ' ' + (de.getAttribute('data-theme') || '')
    const dark = /\bdark\b/i.test(theme) || (!/\blight\b/i.test(theme) && this._themeMql.matches)
    const chat = document.querySelector(CHAT_SURFACE) || document.body
    const text = getComputedStyle(chat).color
    let background = ''
    for (let surface = chat; surface; surface = surface.parentElement) {
      const color = getComputedStyle(surface).backgroundColor
      if (color === 'transparent' || color === 'rgba(0, 0, 0, 0)' || color.endsWith('/ 0)')) continue
      background = color
      break
    }
    const signature = [dark, background, text].join('|')
    if (this._themeSignature === signature) return
    this._themeSignature = signature
    this.root.setAttribute('data-nx-theme', dark ? 'dark' : 'light')
    this.root.style.setProperty('--nx-host-bg', background)
    this.root.style.setProperty('--nx-host-text', text)
  }

  Panel.prototype._buildResizeHandle = function () {
    const self = this
    // Wide (14px) transparent grab zone straddling the panel's left edge, lifted
    // above the floating header pills (z 30) and tree canvas so the whole edge is
    // grabbable. A thin line, centered in the zone, lights up on hover/drag.
    const h = el('div', {}, { class: 'nx-resize-handle', title: 'Drag to resize' })
    // Thin indicator line, centered on the seam; lit via CSS :hover / .nx-dragging.
    h.appendChild(el('div', {}, { class: 'nx-resize-bar' }))

    let drag = null
    h.addEventListener('pointerdown', function (event) {
      if (!event.isPrimary || event.button !== 0) return
      event.preventDefault()
      drag = { id: event.pointerId, x: event.clientX, width: self.dock.getBoundingClientRect().width }
      h.setPointerCapture(event.pointerId)
      h.classList.add('nx-dragging')
    })
    h.addEventListener('pointermove', function (event) {
      if (!drag || drag.id !== event.pointerId) return
      self.width = clamp(drag.width + drag.x - event.clientX, MIN_WIDTH, MAX_WIDTH)
      self._refreshHostLayout()
    })
    function endResize(event) {
      if (!drag || drag.id !== event.pointerId) return
      drag = null
      h.classList.remove('nx-dragging')
      savePreference('nx-panel-width', self.width)
    }
    h.addEventListener('pointerup', endResize)
    h.addEventListener('pointercancel', endResize)
    h.addEventListener('lostpointercapture', endResize)
    this.dock.appendChild(h)
  }

  Panel.prototype._buildHeader = function () {
    const self = this
    // Floating header: two translucent, backdrop-blurred pills hovering over the
    // canvas (mirrors the app's TreePanel TopBar). The container itself is
    // click-through; only the pills take pointer events.
    const header = el('div', {}, { class: 'nx-header' })
    this._header = header

    // ── Left pill: collapse + brand lockup ──────────────────────────────────
    const leftPill = el('div', {}, { class: 'nx-pill nx-pill-left' })

    const collapseBtn = el('button', {}, { class: 'nx-icon-btn', title: 'Collapse tree', type: 'button', 'aria-label': 'Collapse Nodea Tree', html: ICONS.collapse })
    collapseBtn.addEventListener('click', function () {
      self.setCollapsed(true)
      self.launcher.focus({ preventScroll: true })
    })
    this.collapseButton = collapseBtn
    this.dock.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !event.defaultPrevented) collapseBtn.click()
    })
    leftPill.appendChild(collapseBtn)

    const iconURL = safeRuntimeURL('icons/icon128.png')
    if (iconURL) leftPill.appendChild(el('img', {}, { class: 'nx-logo', src: iconURL, alt: 'Nodea' }))

    leftPill.appendChild(el('span', {}, { class: 'nx-wordmark', text: 'Nodea' }))
    header.appendChild(leftPill)

    // ── Right pill: view-mode dropdown + node count ─────────────────────────
    const rightPill = el('div', {}, { class: 'nx-pill nx-pill-right' })

    // view-mode dropdown (Tree / Outline / Full)
    const viewWrap = el('div', {}, { class: 'nx-viewmode' })
    const trigger = el('button', {}, { class: 'nx-viewmode-btn', title: 'View mode' })
    const triggerIcon = el('span', {}, { class: 'nx-viewmode-icon', html: ICONS[self.state.viewMode] })
    trigger.appendChild(triggerIcon)
    trigger.appendChild(el('span', {}, { class: 'nx-viewmode-caret', html: ICONS.chevron }))
    viewWrap.appendChild(trigger)

    const menu = el('div', {}, { class: 'nx-viewmode-menu' })
    this._viewMenuItems = {}
    VIEW_MODES.forEach(function (m) {
      const item = el('button', {}, { class: 'nx-viewmode-item' + (m.id === self.state.viewMode ? ' nx-active' : '') })
      item.appendChild(el('span', {}, { class: 'nx-viewmode-icon', html: ICONS[m.id] }))
      item.appendChild(el('span', { flex: '1', textAlign: 'left' }, { text: m.label }))
      item.appendChild(el('span', {}, { class: 'nx-viewmode-check', html: ICONS.check }))
      item.addEventListener('click', function (e) {
        e.stopPropagation()
        self.setViewMode(m.id)
        self._closeViewMenu()
      })
      self._viewMenuItems[m.id] = item
      menu.appendChild(item)
    })
    const reset = el('button', {}, { class: 'nx-viewmode-item', type: 'button', text: 'Reset map view' })
    reset.addEventListener('click', function () {
      if (self.state.viewMode === 'outline') self.setViewMode('tree')
      self.tree?.fitView()
      self._closeViewMenu()
      trigger.focus()
    })
    menu.appendChild(reset)
    this.resetViewButton = reset
    const pause = el('button', {}, { class: 'nx-viewmode-item', type: 'button', text: 'Pause chat access' })
    pause.addEventListener('click', function (event) {
      if (!event.isTrusted) return
      self._closeViewMenu()
      NX.setChatConsent(false)
    })
    menu.appendChild(pause)
    this.pauseButton = pause
    viewWrap.appendChild(menu)

    trigger.addEventListener('click', function (e) {
      e.stopPropagation()
      viewWrap.classList.contains('nx-open') ? self._closeViewMenu() : self._openViewMenu()
    })
    // Dismiss on any outside click.
    window.addEventListener('click', function () { self._closeViewMenu() })

    rightPill.appendChild(viewWrap)
    this._viewWrap = viewWrap
    this._viewTriggerIcon = triggerIcon
    this._countBadge = el('span', {}, { class: 'nx-count', text: '0' })
    rightPill.appendChild(this._countBadge)

    header.appendChild(rightPill)
    this.dock.appendChild(header)
  }

  Panel.prototype._buildGeminiFooter = function () {
    if (!NX.adapter || NX.adapter.source !== 'gemini') return

    const self = this
    const footer = el('div', {}, { class: 'nx-footer' })
    const note = el('div', {}, { class: 'nx-gemini-note' })
    note.appendChild(el('span', {}, {
      text: 'Viewed paths are saved locally. Gemini does not expose unopened alternatives or true branching.',
    }))
    const clear = el('button', {}, { class: 'nx-gemini-clear', type: 'button', text: 'Clear saved paths' })
    clear.addEventListener('click', async function () {
      clear.disabled = true
      const ok = await NX.adapter.clearCachedTree(self.state.convId)
      if (ok) NX.requestRefresh()
      clear.textContent = ok ? 'Cleared' : 'Could not clear'
      setTimeout(function () {
        clear.disabled = false
        clear.textContent = 'Clear saved paths'
      }, 1800)
    })
    note.appendChild(clear)
    footer.appendChild(note)
    this.dock.appendChild(footer)
    this.geminiFooter = footer
  }


  Panel.prototype._buildColorMenu = function () {
    const self = this
    const menu = el('div', { display: 'none' }, { class: 'nx-color-menu' })
    NX.PALETTE.forEach(function (p) {
      const sw = el('button', {}, { class: 'nx-swatch', type: 'button', title: p.label, 'aria-label': p.label })
      sw.style.background = p.hex || 'transparent'
      if (!p.hex) sw.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 12 12"><line x1="2" y1="10" x2="10" y2="2" stroke="var(--nx-text-muted)" stroke-width="1.4"/></svg>'
      sw.addEventListener('click', function (e) {
        e.stopPropagation()
        if (self._colorTarget !== null) {
          self.state.colors = { ...self.state.colors, [self._colorTarget]: p.hex }
          self._persistColors()
          self._renderBody()
        }
        self._closeColorMenu()
      })
      menu.appendChild(sw)
    })
    this._colorMenu = menu
    this.root.appendChild(menu)
    window.addEventListener('click', function () { self._closeColorMenu() })
  }

  Panel.prototype._openColorMenu = function (pairId, x, y) {
    this._colorTarget = pairId
    this._colorMenu.style.display = 'flex'
    const view = viewport()
    const menu = this._colorMenu.getBoundingClientRect()
    this._colorMenu.style.left = clamp(x, view.x + 4, view.x + view.width - menu.width - 4) + 'px'
    this._colorMenu.style.top = clamp(y, view.y + 4, view.y + view.height - menu.height - 4) + 'px'
  }
  Panel.prototype._closeColorMenu = function () {
    this._colorTarget = null
    this._colorMenu.style.display = 'none'
  }

  Panel.prototype._persistColors = function () {
    if (!this.state.convId) return
    try { chrome.storage.local.set({ ['nx_colors_' + this.state.convId]: this.state.colors }) } catch (e) {}
  }

  // ── Outline view (port of OutlineView) ────────────────────────────────────
  Panel.prototype._renderOutline = function () {
    const self = this
    const pairs = this.state.pairs
    // paddingTop clears the floating header pills (outline starts at dock top).
    const wrap = el('div', { flex: '1', overflowY: 'auto', paddingTop: '56px' })
    if (pairs.length === 0) {
      wrap.appendChild(el('div', { padding: '20px', color: 'var(--nx-text-muted)', fontSize: '12px', textAlign: 'center' }, { html: 'Nodes will appear<br>as you chat' }))
      return wrap
    }
    for (const { pair, depth } of NX.pairTraversal(pairs).order) {
      const isActive =
        pair.id === self.state.selectedNodeId ||
        pair.userNode.id === self.state.selectedNodeId ||
        (pair.aiNode && pair.aiNode.id === self.state.selectedNodeId)
      const title = NX.generateTitle(pair.userNode.content)
      const summary = pair.aiNode ? NX.generateSummary(pair.aiNode.content) : ''
      const short = summary.length > 80 ? summary.slice(0, 77) + '…' : summary
      const color = NX.getPairColor(self.state.colors, pair)
      const row = el('div', {
        paddingLeft: 12 + depth * 16 + 'px',
        paddingRight: '12px',
        paddingTop: '7px',
        paddingBottom: '7px',
        cursor: 'pointer',
        background: isActive ? 'var(--nx-node-active-bg)' : 'transparent',
        borderLeft: '2px solid ' + (color || (isActive ? 'var(--nx-accent)' : 'transparent')),
        borderBottom: '1px solid var(--nx-border)',
      })
      row.appendChild(el('div', { fontSize: '12px', fontWeight: '600', color: 'var(--nx-text-primary)', lineHeight: '1.35' }, { text: title }))
      if (short) row.appendChild(el('div', { fontSize: '11px', color: 'var(--nx-text-muted)', lineHeight: '1.4', marginTop: '2px' }, { text: short }))
      row.addEventListener('click', function () {
        self._onNodeSelect(pair.aiNode ? pair.aiNode.id : pair.userNode.id, pair)
      })
      wrap.appendChild(row)
    }
    return wrap
  }

  // ── Node selection: highlight, navigate Claude there, arm branching ───────
  Panel.prototype._onNodeSelect = function (id, pair) {
    const self = this
    this.state.selectedNodeId = id
    if (this.state.viewMode === 'outline') this._renderBody()
    else this.tree && this.tree.render()
    this._jump?.abort()
    if (pair && canWrite() && !pair.assistantOnly && !this.state.visibleOnly &&
        NX.write.supportsBranching?.() !== false) {
      const pairs = this.state.pairs
      const target = pairs.find((p) => p.id === pair.id) || pair
      // Arm branching only when forking from here differs from a normal send.
      // The tip of the path the host is already displaying is the most common
      // click, and forking from it IS a plain send — intercepting the composer
      // for it adds failure modes without changing the outcome.
      if (this._isActiveLeafPair(pairs, target)) this._disarmBranch()
      else this._armBranch(target)
      // Drive the host's native UI to display this branch (the "go to that spot").
      NX.write.navigateAndReveal(pairs, target).then(function (res) {
        if (res && !res.ok) self._setArmStatus('Couldn’t jump to this branch (' + res.reason + ')')
      })
    } else if (pair && NX.adapter && NX.adapter.revealNode) {
      this._disarmBranch()
      this._jump = new AbortController()
      NX.adapter.revealNode(pair.aiNode || pair.userNode, this.state, this._jump.signal)
    }
  }

  // True when `pair` is the tip of the branch the host is currently displaying
  // (on the active path, with no children) — the place a normal send lands.
  Panel.prototype._isActiveLeafPair = function (pairs, pair) {
    if (!this.state.currentLeaf) return false
    const active = NX.getActivePairIds(pairs, this.state.currentLeaf)
    if (!active.has(pair.id)) return false
    return !pairs.some(function (p) { return p.parentPairId === pair.id })
  }

  // ── Arm banner: shows which node the next prompt will branch from ──────────
  Panel.prototype._buildArmBanner = function () {
    const self = this
    const bar = el('div', { display: 'none' }, { class: 'nx-armbar' })
    const main = el('div', { flex: '1', minWidth: '0' })
    this._armLabel = el('div', {}, { class: 'nx-arm-label', text: 'Branching' })
    this._armStatus = el('div', {}, { class: 'nx-arm-status', text: '' })
    main.appendChild(this._armLabel)
    main.appendChild(this._armStatus)
    bar.appendChild(main)
    const x = el('button', {}, { class: 'nx-arm-x', title: 'Cancel branching (Esc)', html: '✕' })
    x.addEventListener('click', function () { self._disarmBranch() })
    bar.appendChild(x)
    this._armBar = bar
    this.dock.appendChild(bar)
  }

  Panel.prototype._armBranch = function (pair) {
    this._armed = pair
    const title = NX.generateTitle(pair.userNode.content)
    this._armLabel.textContent = '↳ Branching from: ' + title
    this._armStatus.textContent = 'Type your prompt in ' + hostLabel() + '’s box — it forks here.'
    this._armBar.style.display = 'flex'
  }

  Panel.prototype._disarmBranch = function () {
    this._jump?.abort()
    this._armed = null
    if (this._armBar) this._armBar.style.display = 'none'
  }

  Panel.prototype._setArmStatus = function (msg) {
    if (this._armStatus) this._armStatus.textContent = msg
  }

  // Redirect a plain send from the active chat composer to the armed branch.
  Panel.prototype._installSendInterceptor = function () {
    const self = this
    if (!canWrite()) return
    self._restoreComposer = function (text) {
      const ci = NX.write.composerEl()
      if (!ci || ci.textContent.trim()) return false
      ci.focus()
      return document.execCommand('insertText', false, text)
    }
    const trigger = function (event, composer) {
      const text = composer.textContent
      if (!text.trim()) return
      const zone = composer.closest('form') || composer.parentElement
      if (zone?.querySelector('[data-testid*="attachment" i], [data-testid*="file-pill" i]')) {
        self._disarmBranch()
        return
      }
      composer.focus()
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(composer)
      selection.removeAllRanges()
      selection.addRange(range)
      if (!document.execCommand('delete', false, null)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      self._performFork(self._armed, text)
    }
    document.addEventListener('keydown', function (event) {
      if (!self._armed || !self._dockOpen || !event.isTrusted || event.isComposing) return
      if (event.key === 'Escape') { self._disarmBranch(); return }
      if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
      const composer = NX.write.composerEl()
      if (composer?.contains(event.target)) trigger(event, composer)
    }, true)
    document.addEventListener('click', function (event) {
      if (!self._armed || !self._dockOpen || !event.isTrusted) return
      const button = event.target.closest?.('button')
      const composer = NX.write.composerEl()
      if (!button || !composer || button.disabled) return
      const form = composer.closest('form')
      if (form && !form.contains(button)) return
      if (button.matches('[data-testid="send-button"], [data-testid="composer-submit-button"]') ||
          (form && /^send\b/i.test(button.getAttribute('aria-label') || ''))) trigger(event, composer)
    }, true)
  }

  Panel.prototype._performFork = function (target, text) {
    const self = this
    if (!target || !NX.write) return
    this._armed = null // stop intercepting so our own programmatic send isn't blocked
    const conversation = this.state.convId
    const stillHere = () => self.chatAccess && conversation === NX.adapter.conversationIdFromUrl()
    this._setArmStatus('Branching…')
    const pairs = this.state.pairs
    const t = pairs.find((p) => p.id === target.id) || target
    NX.write.forkFromNode(pairs, t, text, stillHere).then(function (res) {
      if (!stillHere()) return
      if (res && res.ok) {
        self._setArmStatus(res.mode === 'continue' ? 'Continuing…' : 'Branch created — generating…')
        if (NX.requestRefresh) {
          setTimeout(NX.requestRefresh, 2500)
          setTimeout(NX.requestRefresh, 6000)
          setTimeout(function () {
            if (stillHere() && !self._armed) { NX.requestRefresh(); self._disarmBranch() }
          }, 9000)
        } else {
          setTimeout(function () { self._disarmBranch() }, 4000)
        }
      } else {
        self._failFork(text, (res && res.reason) || 'unknown')
      }
    }).catch(function (err) {
      if (stillHere()) self._failFork(text, (err && err.message) || 'unexpected error')
    })
  }

  // Fork didn't go through. Restore the prompt so it's never silently lost, but
  // DROP the intercept — re-arming here made every subsequent Enter re-run the
  // same broken fork, which read as "the extension won't let me send anything".
  // The banner stays visible (armed=null already stops interception) with the
  // reason and how to retry.
  Panel.prototype._failFork = function (text, reason) {
    this._armed = null
    const restored = this._restoreComposer?.(text)
    if (this._armLabel) this._armLabel.textContent = 'Branch failed'
    this._setArmStatus(restored ? reason + ' — prompt restored. Enter sends normally.' : reason + ' — check your chat draft before retrying.')
    if (this._armBar) this._armBar.style.display = 'flex'
  }

  // ── View switching ────────────────────────────────────────────────────────
  Panel.prototype.setViewMode = function (mode) {
    this.state.viewMode = mode
    if (this._viewTriggerIcon) this._viewTriggerIcon.innerHTML = ICONS[mode] || ''
    for (const m in this._viewMenuItems) {
      this._viewMenuItems[m].classList.toggle('nx-active', m === mode)
    }
    this._renderBody()
  }

  Panel.prototype._openViewMenu = function () {
    if (this._viewWrap) this._viewWrap.classList.add('nx-open')
  }
  Panel.prototype._closeViewMenu = function () {
    if (this._viewWrap) this._viewWrap.classList.remove('nx-open')
  }

  Panel.prototype._renderBody = function () {
    if (!this.chatAccess) {
      this.tree = null
      this.resetViewButton.hidden = true
      this.pauseButton.hidden = true
      if (this.geminiFooter) this.geminiFooter.hidden = true
      if (this.body.firstChild?.className === 'nx-privacy-notice') return
      const notice = el('div', {}, { class: 'nx-privacy-notice' })
      notice.appendChild(el('p', {}, {
        text: 'Nodea Tree uses your existing chat-site session to read the messages in the open conversation and draw its map. Viewed Gemini paths are saved in this Chrome profile. Nodea receives no chat content.',
      }))
      const button = el('button', {}, { class: 'nx-privacy-action', type: 'button', text: 'Allow chat access' })
      button.addEventListener('click', function (event) {
        if (event.isTrusted) NX.setChatConsent(true)
      })
      notice.appendChild(button)
      this.body.replaceChildren(notice)
      return
    }
    this.resetViewButton.hidden = false
    this.pauseButton.hidden = false
    if (this.geminiFooter) this.geminiFooter.hidden = false
    if (this.state.viewMode === 'outline') {
      this.body.replaceChildren(this._renderOutline())
    } else {
      if (!this.tree) {
        this.body.replaceChildren()
        this.tree = new NX.TreeView(this.body, this.state, {
          onSelect: (id, pair) => this._onNodeSelect(id, pair),
          onColorMenu: (pairId, x, y) => this._openColorMenu(pairId, x, y),
        })
      } else if (!this.tree.container.isConnected) {
        this.body.replaceChildren(this.tree.container)
      }
      this.tree.render()
    }
  }

  Panel.prototype.setChatAccess = function (enabled) {
    if (this.chatAccess === enabled) return
    this.chatAccess = enabled
    if (!enabled) {
      this._disarmBranch()
      this.update({ nodes: [], convId: null, currentLeaf: null, convName: 'Conversation' })
    } else {
      this._renderBody()
    }
  }

  Panel.prototype._watchHostLayout = function () {
    const self = this
    const overlays = NATIVE_DIALOGS + (NX.adapter.host === 'chatgpt' ? ', ' + RIGHT_PANELS : '')
    const relevant = overlays + ', ' + CHAT_SURFACE
    let frame = 0
    let themeChanged = false
    function schedule(sampleTheme = false) {
      themeChanged ||= sampleTheme
      if (frame) return
      frame = requestAnimationFrame(function () {
        frame = 0
        if (themeChanged) self._applyTheme()
        themeChanged = false
        self._refreshHostLayout()
      })
    }
    const observer = new MutationObserver((changes) => {
      const chat = document.querySelector(CHAT_SURFACE)
      for (const change of changes) {
        const target = change.target
        if (change.type === 'attributes') {
          if (target === document.documentElement || target === document.body || (chat && target.contains(chat))) {
            schedule(true)
          } else if (target.matches(relevant) || target.closest(overlays) || target.querySelector(overlays)) {
            schedule()
          }
          continue
        }
        for (const node of [...change.addedNodes, ...change.removedNodes]) {
          if (node instanceof Element && (node.matches(relevant) || node.querySelector(relevant))) schedule(true)
        }
      }
    })
    const themeAttrs = ['class', 'style', 'data-theme', 'data-color-scheme']
    observer.observe(document.documentElement, { attributes: true, attributeFilter: themeAttrs })
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['aria-hidden', 'aria-modal', 'open', 'hidden', 'inert', 'role', 'data-state', ...themeAttrs],
    })
    const onOverlayMotion = (event) => {
      if (event.target instanceof Element && event.target.closest(overlays)) schedule()
    }
    for (const event of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) {
      document.addEventListener(event, onOverlayMotion, true)
    }
    const resize = () => schedule(true)
    window.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('scroll', resize)
    this._applyTheme()
  }

  Panel.prototype._hostHasOverlay = function () {
    const isChatGPT = NX.adapter.host === 'chatgpt'
    const selectors = isChatGPT ? NATIVE_DIALOGS + ', ' + RIGHT_PANELS : NATIVE_DIALOGS
    const width = window.innerWidth
    const height = window.innerHeight
    const bodyRight = document.body.getBoundingClientRect().right
    for (const surface of document.querySelectorAll(selectors)) {
      if (this.root.contains(surface) || surface.closest('[hidden], [inert], [aria-hidden="true"], [data-state="closed"]')) continue
      if (surface.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue
      const rect = surface.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1 || rect.right <= 0 || rect.left >= width ||
          rect.bottom <= 0 || rect.top >= height) continue
      const style = getComputedStyle(surface)
      if (style.visibility !== 'visible' || style.opacity === '0') continue
      if (surface.matches(NATIVE_DIALOGS)) return true
      // ChatGPT also opens non-modal side views. Exclude narrow controls and the
      // ordinary left navigation, including while the chat is squeezed by Nodea.
      const minimumHeight = surface.matches(NAMED_PANELS) ? 24 : 140
      const rightAligned = Math.abs(rect.right - width) <= 36 || Math.abs(rect.right - bodyRight) <= 36
      const rightSide = rect.left > 100 && rect.left + rect.width / 2 > Math.min(width, bodyRight) * 0.55
      if (rect.width >= 170 && rect.height >= minimumHeight && rightAligned &&
          (rightSide || (surface.matches(NAMED_PANELS) && rect.width >= Math.min(width, bodyRight) * 0.9))) return true
    }
    return false
  }

  Panel.prototype._refreshHostLayout = function () {
    const view = viewport()
    const compact = view.width < COMPACT_WIDTH
    this.collapsed = this.collapsePreference ?? compact
    const obstructed = this._visible && this._hostHasOverlay()
    // A viewer can disappear through CSS alone, without a DOM mutation.
    if (obstructed) {
      this._overlayCheck ||= setTimeout(() => {
        this._overlayCheck = 0
        this._refreshHostLayout()
      }, 320)
    } else if (this._overlayCheck) {
      clearTimeout(this._overlayCheck)
      this._overlayCheck = 0
    }
    const open = this._visible && !obstructed && !this.collapsed
    const width = Math.min(this.width, compact ? view.width : view.width - 440)
    const opened = open && !this._dockOpen
    this._dockOpen = open
    this.root.hidden = !this._visible || obstructed
    this.dock.hidden = !open
    this.launcher.hidden = open || this.launcherHidden
    if (this.root.hidden || this.launcher.hidden) this._closeLauncherMenu()
    this.dock.style.width = width + 'px'
    if (!open) {
      this._disarmBranch()
      this._closeColorMenu()
      this._closeViewMenu()
    }
    this._placeLauncher()
    this._reserveSpace(open && !compact ? width : 0)
    if (opened && this.chatAccess) this._renderBody()
  }

  Panel.prototype._reserveSpace = function (width) {
    const root = document.documentElement
    if (width === this._reservedWidth) return
    this._reservedWidth = width
    if (width > 0) {
      root.style.setProperty('--nodea-dock-width', width + 'px')
      root.setAttribute('data-nodea-dock', NX.adapter.host)
    } else {
      root.style.removeProperty('--nodea-dock-width')
      root.removeAttribute('data-nodea-dock')
    }
  }

  Panel.prototype.setCollapsed = function (collapsed) {
    this.collapsePreference = collapsed
    savePreference('nx-panel-collapsed', collapsed)
    this._refreshHostLayout()
    if (this._dockOpen) NX.requestRefresh?.()
  }

  Panel.prototype.toggle = function () {
    if (this.collapsed && this.launcherHidden) {
      this.launcherHidden = false
      savePreference(LAUNCHER_HIDDEN_KEY, false)
    }
    this.setCollapsed(!this.collapsed)
  }

  Panel.prototype._placeLauncher = function () {
    const bounds = launcherBounds()
    this.launcher.style.left = bounds.left + bounds.width * this.launcherPosition.x + 'px'
    this.launcher.style.top = bounds.top + bounds.height * this.launcherPosition.y + 'px'
    if (!this.launcherMenu.hidden) this._placeLauncherMenu()
  }

  Panel.prototype._placeLauncherMenu = function () {
    const view = viewport()
    const logo = this.launcher.getBoundingClientRect()
    const menu = this.launcherMenu.getBoundingClientRect()
    const margin = 8
    const below = logo.bottom + 6
    const top = below + menu.height <= view.y + view.height - margin ? below : logo.top - menu.height - 6
    this.launcherMenu.style.left = clamp(logo.right - menu.width, view.x + margin, view.x + view.width - menu.width - margin) + 'px'
    this.launcherMenu.style.top = clamp(top, view.y + margin, view.y + view.height - menu.height - margin) + 'px'
  }

  Panel.prototype._closeLauncherMenu = function () {
    if (this.launcherMenu.hidden) return
    this.launcherMenu.hidden = true
    this.launcher.setAttribute('aria-expanded', 'false')
  }

  Panel.prototype._moveLauncher = function (left, top) {
    const bounds = launcherBounds()
    if (bounds.width) this.launcherPosition.x = clamp((left - bounds.left) / bounds.width, 0, 1)
    if (bounds.height) this.launcherPosition.y = clamp((top - bounds.top) / bounds.height, 0, 1)
    this._placeLauncher()
  }

  Panel.prototype._buildLauncher = function () {
    const self = this
    const button = el('button', { width: LAUNCHER_SIZE + 'px', height: LAUNCHER_SIZE + 'px' }, {
      class: 'nx-launcher', type: 'button',
      'aria-label': 'Open Nodea Tree', 'aria-controls': 'nodea-tree-dock',
      'aria-haspopup': 'menu', 'aria-expanded': 'false',
      title: 'Open Nodea Tree. Drag to move or right-click to hide.',
    })
    this.dock.id = 'nodea-tree-dock'
    const iconURL = safeRuntimeURL('icons/icon128.png')
    if (iconURL) button.appendChild(el('img', {}, { src: iconURL, alt: '', draggable: 'false' }))
    else button.textContent = 'N'
    this.launcher = button
    this.root.appendChild(button)

    const menu = el('div', {}, { class: 'nx-launcher-menu', role: 'menu', 'aria-label': 'Nodea logo' })
    menu.hidden = true
    const hide = el('button', {}, { type: 'button', role: 'menuitem', text: 'Hide Nodea logo' })
    menu.appendChild(hide)
    this.launcherMenu = menu
    this.root.appendChild(menu)

    function openMenu(event) {
      event.preventDefault()
      menu.hidden = false
      button.setAttribute('aria-expanded', 'true')
      self._placeLauncherMenu()
      hide.focus({ preventScroll: true })
    }
    button.addEventListener('contextmenu', openMenu)
    hide.addEventListener('click', function () {
      self.launcherHidden = true
      savePreference(LAUNCHER_HIDDEN_KEY, true)
      self._refreshHostLayout()
    })
    window.addEventListener('storage', function (event) {
      if (event.storageArea !== localStorage || (event.key !== LAUNCHER_HIDDEN_KEY && event.key !== null)) return
      const hidden = loadPreference(LAUNCHER_HIDDEN_KEY, false) === true
      if (hidden === self.launcherHidden) return
      self.launcherHidden = hidden
      self._refreshHostLayout()
    })
    menu.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      self._closeLauncherMenu()
      button.focus({ preventScroll: true })
    })
    window.addEventListener('pointerdown', function (event) {
      if (!menu.contains(event.target) && !button.contains(event.target)) self._closeLauncherMenu()
    }, true)
    menu.addEventListener('focusout', function (event) {
      if (!menu.contains(event.relatedTarget)) self._closeLauncherMenu()
    })

    let drag = null
    let suppressClick = false
    button.addEventListener('pointerdown', function (event) {
      if (!event.isPrimary || event.button !== 0) return
      const rect = button.getBoundingClientRect()
      suppressClick = false
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top }
      button.setPointerCapture(event.pointerId)
    })
    button.addEventListener('pointermove', function (event) {
      if (!drag || drag.id !== event.pointerId) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (!suppressClick && Math.hypot(dx, dy) < 5) return
      suppressClick = true
      self._moveLauncher(drag.left + dx, drag.top + dy)
    })
    function finishDrag(event) {
      if (!drag || drag.id !== event.pointerId) return
      drag = null
      if (suppressClick) savePreference('nx-launcher-position', self.launcherPosition)
    }
    button.addEventListener('pointerup', finishDrag)
    button.addEventListener('pointercancel', finishDrag)
    button.addEventListener('lostpointercapture', finishDrag)
    button.addEventListener('click', function (event) {
      if (suppressClick && event.detail !== 0) {
        suppressClick = false
        return
      }
      self.setCollapsed(false)
      self.collapseButton.focus({ preventScroll: true })
    })
    button.addEventListener('keydown', function (event) {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        openMenu(event)
        return
      }
      const offset = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key]
      if (!offset) return
      const rect = button.getBoundingClientRect()
      self._moveLauncher(rect.left + offset[0], rect.top + offset[1])
      savePreference('nx-launcher-position', self.launcherPosition)
      event.preventDefault()
    })
  }

  // ── Public: feed new tree data in ─────────────────────────────────────────
  Panel.prototype.update = function (data) {
    const convChanged = data.convId !== this.state.convId
    const followedLeaf = this.state.selectedNodeId === this.state.currentLeaf
    this.state.nodes = data.nodes
    this.state.pairs = NX.buildPairs(data.nodes)
    this.state.visibleOnly = data.visibleOnly === true
    if (this.state.visibleOnly && this._armed) this._disarmBranch()
    this.state.convId = data.convId
    this.state.convName = data.convName
    this.state.currentLeaf = data.currentLeaf
    if (convChanged) {
      this._disarmBranch()
      this._closeColorMenu()
      this.state.colors = {}
      this._loadColors()
      this.tree?.resetView()
    }
    if (convChanged || followedLeaf || !data.nodes.some((node) => node.id === this.state.selectedNodeId)) {
      this.state.selectedNodeId = data.currentLeaf
    }
    this._countBadge.textContent = String(this.state.pairs.length)
    if (this._dockOpen) this._renderBody()
  }

  Panel.prototype._loadColors = function () {
    const self = this
    const convId = this.state.convId
    if (!convId) return
    const key = 'nx_colors_' + convId
    try {
      chrome.storage.local.get(key, function (res) {
        if (chrome.runtime.lastError || self.state.convId !== convId) return
        self.state.colors = { ...res[key], ...self.state.colors }
        if (self._dockOpen) self._renderBody()
      })
    } catch (e) { this.state.colors = {} }
  }

  NX.Panel = Panel
})()
