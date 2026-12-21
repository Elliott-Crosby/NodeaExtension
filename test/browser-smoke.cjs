/* Runs against an isolated Chromium profile with synthetic host pages and no chat accounts. */
const assert = require('node:assert/strict')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs/promises')
const { chromium } = require(process.env.NODEA_PLAYWRIGHT_MODULE || 'playwright')

const source = path.resolve(__dirname, '..')
const ids = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444',
  '55555555-5555-5555-5555-555555555555']
const geminiURL = 'https://gemini.google.com/app/gemini-test'
const chatURL = 'https://chatgpt.com/c/'
const transcriptId = '66666666-6666-4666-8666-666666666666'
const promptId = '77777777-7777-4777-8777-777777777777'
const replyId = '88888888-8888-4888-8888-888888888888'
const followupId = '99999999-9999-4999-8999-999999999999'
const panelSelector = '#nodea-ext-root'
const options = { timeout: 8000 }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let claudeText = 'Initial answer'
let claudeRequests = 0
let geminiText = 'Draft first'
let geminiEmpty = false
let geminiStreaming = false

function markup(body = '') {
  return '<!doctype html><html><head><style>body{margin:0;width:100vw} .stage-layout,[data-app-shell-frame]{width:100vw}</style></head><body>' + body + '</body></html>'
}

function chatGPTTree(id) {
  const mapping = {}
  const length = id === ids[3] ? 180 : id === ids[4] ? 2 : 1
  for (let i = 0; i < length; i++) {
    mapping['u' + i] = {
      parent: i ? 'a' + (i - 1) : null, children: ['a' + i],
      message: { author: { role: 'user' }, content: { parts: ['Prompt ' + id.slice(0, 4) + ' step ' + i] }, create_time: i * 2 + 1 },
    }
    mapping['a' + i] = {
      parent: 'u' + i, children: i + 1 < length ? ['u' + (i + 1)] : [],
      message: { author: { role: 'assistant' }, content: { parts: ['Answer step ' + i] }, create_time: i * 2 + 2 },
    }
  }
  return { title: 'Fixture ' + id.slice(0, 4), conversation_id: id, current_node: 'a' + (length - 1), mapping }
}

async function installRoutes(context) {
  await context.route('https://**/*', async route => {
    const url = new URL(route.request().url())
    const pathname = url.pathname
    if (route.request().isNavigationRequest()) {
      assert.ok(['claude.ai', 'chatgpt.com', 'chat.openai.com', 'gemini.google.com', 'nodea.ai', 'www.nodea.ai'].includes(url.hostname))
      if (url.hostname === 'gemini.google.com') {
        const turn = '<conversation-container><user-query>Gemini question</user-query><model-response>' + geminiText + '</model-response></conversation-container>'
        const stop = geminiStreaming ? '<button data-test-id="stop-button">Stop</button>' : ''
        return route.fulfill({ contentType: 'text/html', body: markup(geminiEmpty ? '' : turn + stop) })
      }
      const composer = '<form><div id="prompt-textarea" data-testid="chat-input" contenteditable="true"></div><button type="button" data-testid="send-button">Send</button></form>'
      if (pathname.endsWith(transcriptId)) {
        const turn = '<section data-turn-key="' + promptId + '"><div data-accepted-prompt-id="' + promptId + '"><button>Fixture.pdf</button></div>' +
          '<div data-local-conversation-final-assistant data-turn-response><div data-response-body data-chatgpt-selection-message-id="' + replyId + '">Visible final reply</div></div>' +
          '<div>Hidden trace fixture</div></section>'
        const followup = '<section data-turn-key="' + followupId + '"><div data-accepted-prompt-id="' + followupId + '"><span data-user-message-bubble>What else?</span></div></section>'
        const foreign = '<aside><section data-turn-key="' + ids[0] + '"><div data-accepted-prompt-id="' + ids[0] + '"><span data-user-message-bubble>Different conversation</span></div></section></aside>'
        return route.fulfill({ contentType: 'text/html', body: markup('<div data-app-shell-page-surface data-app-shell-frame><main style="background:#251940;color:#eedfff">' +
          '<div aria-label="Conversation" role="region">' + turn + followup + '</div>' + foreign + composer + '</main></div>') })
      }
      const chat = '<main class="stage-layout">' + composer + '</main>'
      return route.fulfill({ contentType: 'text/html', body: markup(chat) })
    }
    if (url.hostname === 'claude.ai' && pathname === '/api/organizations') {
      return route.fulfill({ json: [{ uuid: 'fixture-org' }] })
    }
    if (url.hostname === 'claude.ai' && pathname.includes('/chat_conversations/')) {
      claudeRequests++
      return route.fulfill({ json: { uuid: ids[0], current_leaf_message_uuid: 'a1', chat_messages: [
        { uuid: 'u1', sender: 'human', text: 'Claude question' },
        { uuid: 'a1', sender: 'assistant', parent_message_uuid: 'u1', text: claudeText },
      ] } })
    }
    if (['chatgpt.com', 'chat.openai.com'].includes(url.hostname)) {
      if (pathname === '/api/auth/session') return route.fulfill({ json: { accessToken: 'synthetic-token' } })
      if (pathname.startsWith('/backend-api/conversation/')) {
        const id = pathname.split('/').at(-1)
        if (id === transcriptId) return route.fulfill({ status: 503, json: {} })
        if (id === ids[1]) await wait(750)
        return route.fulfill({ json: chatGPTTree(id) })
      }
    }
    return route.abort()
  })
}

async function count(page, expected) {
  await page.locator(panelSelector + ' .nx-count').filter({ hasText: new RegExp('^' + expected + '$') }).waitFor(options)
}

async function chooseView(page, mode) {
  await page.getByTitle('View mode').click(options)
  await page.locator(panelSelector + ' .nx-viewmode-menu').getByText(mode, { exact: true }).click(options)
}

async function waitForDock(page, open) {
  await page.locator(panelSelector + ' .nx-dock').waitFor({ ...options, state: open ? 'visible' : 'hidden' })
}

async function checkCurrentTranscript(context) {
  const page = await context.newPage()
  await page.goto(chatURL + transcriptId)
  await count(page, 2)
  const getLayout = () => page.evaluate(() => {
    const dock = document.querySelector('.nx-dock')
    const bounds = dock.getBoundingClientRect()
    return {
      width: Math.round(bounds.width),
      composerFits: document.querySelector('form').getBoundingClientRect().right <= bounds.left + 1,
      background: getComputedStyle(dock).backgroundColor,
      dots: getComputedStyle(document.querySelector('.nx-canvas')).backgroundSize,
    }
  })
  assert.deepEqual(await getLayout(), { width: 272, composerFits: true, background: 'rgb(37, 25, 64)', dots: '30px 30px' })
  await page.locator('main').evaluate(main => { main.style.backgroundColor = 'rgb(22, 22, 22)' })
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.nx-dock')).backgroundColor === 'rgb(22, 22, 22)')
  assert.equal(await page.locator('.nx-world svg > :is(path, line)').count(), 1)
  assert.match(await page.locator('[data-node-id="' + replyId + '"]').innerText(), /Attachment\s+Visible final reply/)
  assert.equal(await page.locator(panelSelector).getByText('Hidden trace fixture').count(), 0)

  const result = await page.evaluate(async () => {
    const canvas = document.querySelector('.nx-canvas')
    const world = canvas.firstElementChild
    const card = world.querySelector('[data-node-id]')
    const start = world.style.transform
    for (let i = 0; i < 60; i++) {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: i % 2 ? -120 : 120, cancelable: true, clientX: 1150, clientY: 120 }))
    }
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 14, deltaY: 4, cancelable: true }))
    await new Promise(resolve => requestAnimationFrame(resolve))
    return { cardReused: world.querySelector('[data-node-id]') === card, moved: world.style.transform !== start }
  })
  assert.deepEqual(result, { cardReused: true, moved: true })
  await page.getByTitle('View mode').click(options)
  await page.getByRole('button', { name: 'Reset map view' }).click(options)
  const firstCard = page.locator('.nx-card').first()
  const nextCard = page.locator('.nx-card').nth(1)
  const dimensions = await firstCard.evaluate(card => [card.offsetWidth, card.offsetHeight])
  const nextY = (await nextCard.boundingBox()).y
  assert.deepEqual(dimensions, [216, 88])
  await firstCard.hover()
  await page.waitForFunction(() => document.querySelector('.nx-card').offsetHeight === 132, null, options)
  const nudgedY = (await nextCard.boundingBox()).y
  assert.ok(nudgedY - nextY >= 20 && nudgedY - nextY <= 27)
  assert.ok(nudgedY - ((await firstCard.boundingBox()).y + (await firstCard.boundingBox()).height) >= 12)
  assert.equal(await firstCard.locator('.nx-card-summary').evaluate(summary => getComputedStyle(summary).webkitLineClamp), '4')
  await page.mouse.move(4, 4)
  await page.waitForFunction(() => document.querySelector('.nx-card').offsetHeight === 88, null, options)
  assert.ok(Math.abs((await nextCard.boundingBox()).y - nextY) < 1)
  await firstCard.hover()
  await firstCard.getByRole('button', { name: 'Node color' }).click(options)
  await page.getByRole('button', { name: 'Red', exact: true }).click(options)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.nx-card')).borderTopColor === 'rgb(239, 68, 68)', null, options)
  await page.reload()
  await count(page, 2)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.nx-card')).borderTopColor === 'rgb(239, 68, 68)', null, options)
  await firstCard.hover()
  await firstCard.getByRole('button', { name: 'Node color' }).click(options)
  await page.getByRole('button', { name: 'Default', exact: true }).click(options)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.nx-card')).borderTopColor !== 'rgb(239, 68, 68)', null, options)
  console.log('PASS compact hover keeps clearance and node colors apply, persist, and reset')
  await page.locator('[data-response-body]').evaluate((reply) => {
    reply.textContent = 'Updated visible reply'
    window.dispatchEvent(new Event('focus'))
  })
  await page.locator('[data-node-id="' + replyId + '"]').getByText('Updated visible reply').waitFor(options)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => {
    const main = document.querySelector('main')
    const transcript = main.querySelector('[aria-label="Conversation"]')
    const [first, last] = transcript.querySelectorAll('section')
    main.style.cssText = 'height:400px;overflow:auto;position:relative;overflow-anchor:none'
    first.style.cssText = 'position:absolute;top:500px'
    last.style.cssText = 'position:absolute;top:5000px'
    main.scrollTop = 5000
    first.remove()
    main.addEventListener('scroll', () => {
      if (main.scrollTop < 700 && !first.isConnected) transcript.prepend(first)
    })
  })
  await page.locator('[data-node-id="' + replyId + '"]').click(options)
  await page.waitForFunction(() => {
    const target = document.querySelector('[data-response-body]')
    return target && target.getBoundingClientRect().top > 0 && target.getBoundingClientRect().bottom < 400
  }, null, options)
  await chooseView(page, 'Outline')
  await page.locator(panelSelector).getByText(/^What else$/i).click(options)
  await page.waitForFunction(() => document.querySelector('main').scrollTop > 4400, null, options)
  console.log('PASS jumping to an unmounted earlier turn and back through Outline')
  await page.evaluate(pathname => history.pushState(null, '', pathname), '/c/' + ids[2])
  await count(page, 1)
  assert.equal(await page.locator(panelSelector).getByText('What else', { exact: true }).count(), 0)
  assert.equal(await page.locator(panelSelector).getByText('Attachment', { exact: true }).count(), 0)
  console.log('PASS old mounted ChatGPT turns stay out of the next conversation')
  await page.close()
  console.log('PASS current ChatGPT layout, live theme changes, file-only DOM fallback, and 61 pan/zoom events without replacing cards')
}

async function measureLayout(page) {
  return page.evaluate(() => ({
    dock: document.documentElement.dataset.nodeaDock || null,
    viewport: innerWidth,
    body: document.body.getBoundingClientRect().width,
    transform: getComputedStyle(document.body).transform,
  }))
}

async function openHostSurface(page, kind) {
  await page.evaluate(kind => {
    const element = document.createElement(kind === 'aside' ? 'aside' : 'section')
    element.id = 'fixture-surface'
    if (kind === 'dialog') element.setAttribute('role', 'dialog')
    if (kind !== 'aside' && kind !== 'dialog') element.dataset.testid = kind
    element.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:360px;z-index:20'
    if (kind === 'aside') element.style.height = '100vh'
    const action = document.createElement('button')
    action.textContent = 'Viewer control'
    action.addEventListener('click', () => { action.textContent = 'Viewer clicked' })
    element.appendChild(action)
    document.body.appendChild(element)
  }, kind)
}

async function checkVisibilityAndDrag(page, worker) {
  const launcher = page.getByRole('button', { name: 'Open Nodea Tree', exact: true })
  const collapse = page.getByRole('button', { name: 'Collapse Nodea Tree', exact: true })
  await collapse.click(options)
  await launcher.waitFor(options)
  const initial = await launcher.boundingBox()
  assert.equal(initial.width, 30)
  assert.equal(initial.height, 30)
  assert.ok(initial.x + initial.width > 1200 && initial.y + initial.height > 670)
  assert.deepEqual(await measureLayout(page), { dock: null, viewport: 1280, body: 1280, transform: 'none' })
  await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2)
  await page.mouse.down()
  await page.mouse.move(320, 290, { steps: 20 })
  await page.mouse.up()
  await waitForDock(page, false)
  let moved = await launcher.boundingBox()
  assert.ok(moved.x < 330 && moved.x > 275 && moved.y > 244 && moved.y < 295)
  await page.reload()
  await launcher.waitFor(options)
  const afterReload = await launcher.boundingBox()
  assert.ok(Math.abs(moved.x - afterReload.x) <= 1 && Math.abs(moved.y - afterReload.y) <= 1)
  await launcher.focus()
  await page.keyboard.press('ArrowRight')
  moved = await launcher.boundingBox()
  assert.ok(moved.x >= afterReload.x + 19)
  await page.keyboard.press('Enter')
  await waitForDock(page, true)
  await count(page, 1)
  assert.equal((await measureLayout(page)).dock, 'chatgpt')
  assert.equal((await measureLayout(page)).body, 1008)

  for (const kind of ['dialog', 'file-preview', 'attachment-preview', 'document-viewer', 'canvas-editor', 'side-panel', 'aside']) {
    await openHostSurface(page, kind)
    try {
      await waitForDock(page, false)
    } catch (error) {
      throw new Error('Dock did not yield to ' + kind + ': ' + JSON.stringify(await page.locator('#fixture-surface').boundingBox()), { cause: error })
    }
    assert.equal((await measureLayout(page)).transform, 'none', kind)
    await page.getByRole('button', { name: 'Viewer control' }).click(options)
    await page.getByRole('button', { name: 'Viewer clicked' }).waitFor(options)
    await page.locator('#fixture-surface').evaluate(element => element.remove())
    await waitForDock(page, true)
  }
  await openHostSurface(page, 'file-preview')
  await waitForDock(page, false)
  await page.locator('#fixture-surface').evaluate(element => { element.hidden = true })
  await waitForDock(page, true)
  await page.evaluate(() => {
    document.querySelector('#fixture-surface').remove()
    const wrapper = document.createElement('div')
    wrapper.id = 'fixture-viewer-wrapper'
    wrapper.innerHTML = '<aside style="position:fixed;right:0;top:0;width:360px;height:100vh">PDF viewer</aside>'
    document.body.append(wrapper)
  })
  await waitForDock(page, false)
  await page.evaluate(() => document.styleSheets[0].insertRule('#fixture-viewer-wrapper { opacity: 0 }'))
  await waitForDock(page, true)

  await collapse.click(options)
  await openHostSurface(page, 'dialog')
  await launcher.waitFor({ ...options, state: 'hidden' })
  await page.locator('#fixture-surface').last().evaluate(element => element.remove())
  await launcher.waitFor(options)
  await waitForDock(page, false)
  await page.setViewportSize({ width: 390, height: 650 })
  await launcher.waitFor(options)
  const compact = await launcher.boundingBox()
  assert.ok(compact.x >= 0 && compact.x + compact.width <= 390)
  await launcher.click(options)
  await waitForDock(page, true)
  assert.equal((await measureLayout(page)).dock, null)
  await collapse.press('Escape')
  await launcher.waitFor(options)
  console.log('PASS drag, click, keyboard, reload, compact viewport, and seven native viewer/drawer variants')

  const hideLogo = page.getByRole('menuitem', { name: 'Hide Nodea logo' })
  await launcher.focus()
  await page.keyboard.press('Shift+F10')
  await hideLogo.waitFor(options)
  await page.keyboard.press('Escape')
  await hideLogo.waitFor({ ...options, state: 'hidden' })
  const otherChat = await page.context().newPage()
  await otherChat.goto(chatURL + ids[0])
  const otherLogo = otherChat.getByRole('button', { name: 'Open Nodea Tree', exact: true })
  await otherLogo.waitFor(options)
  await page.bringToFront()
  await launcher.click({ ...options, button: 'right' })
  await hideLogo.click(options)
  await launcher.waitFor({ ...options, state: 'hidden' })
  await otherLogo.waitFor({ ...options, state: 'hidden' })
  await page.reload()
  await page.locator(panelSelector).waitFor({ ...options, state: 'attached' })
  assert.equal(await launcher.isVisible(), false)
  await waitForDock(page, false)
  await worker.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url })
    await chrome.tabs.sendMessage(tab.id, { type: 'NX_TOGGLE' })
  }, page.url())
  await waitForDock(page, true)
  await otherLogo.waitFor(options)
  await waitForDock(otherChat, false)
  await otherChat.close()
  await collapse.click(options)
  await launcher.waitFor(options)
  console.log('PASS right-click and keyboard menu, hide across tabs and reload, and toolbar recovery')
}

async function readEncryptedStore(worker, id) {
  return worker.evaluate(async id => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('nodea-tree-local', 1)
      request.onupgradeneeded = () => request.transaction.abort()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => request.error.name === 'AbortError' ? resolve(null) : reject(request.error)
    })
    if (!database) return { encrypted: false }
    const get = (store, key) => new Promise((resolve, reject) => {
      const request = database.transaction(store).objectStore(store).get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const record = await get('gemini-paths', id)
    const key = await get('keys', 'gemini')
    return { encrypted: record?.data instanceof ArrayBuffer, iv: record?.iv.length, extractable: key?.extractable }
  }, id)
}

async function checkGemini(context, worker) {
  const page = await context.newPage()
  await page.goto(geminiURL)
  await count(page, 1)
  geminiText = 'Draft second'
  await page.reload()
  await count(page, 2)
  await chooseView(page, 'Outline')
  await page.locator(panelSelector).getByText('Draft first', { exact: true }).waitFor(options)
  await page.locator(panelSelector).getByText('Draft second', { exact: true }).waitFor(options)
  assert.deepEqual(await readEncryptedStore(worker, 'gemini-test'), { encrypted: true, iv: 12, extractable: false })
  assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('nx-gemini-tree:gemini-test'))['nx-gemini-tree:gemini-test']), undefined)

  // Two tabs that see different drafts must merge into the same profile cache.
  geminiText = 'Draft third'
  const third = await context.newPage()
  await third.goto(geminiURL)
  await count(third, 3)
  geminiText = 'Draft fourth'
  const fourth = await context.newPage()
  await fourth.goto(geminiURL)
  await count(fourth, 4)
  await Promise.all([third.close(), fourth.close()])
  geminiEmpty = true
  await page.reload()
  await count(page, 0)
  assert.equal(await page.locator(panelSelector).getByText('Draft fourth', { exact: true }).count(), 0)
  geminiEmpty = false

  geminiStreaming = true
  geminiText = 'Transient answer'
  await page.reload()
  await count(page, 5)
  geminiStreaming = false
  geminiText = 'Finished answer'
  await page.reload()
  await count(page, 5)
  await chooseView(page, 'Outline')
  assert.equal(await page.locator(panelSelector).getByText('Transient answer', { exact: true }).count(), 0)
  await page.getByRole('button', { name: 'Clear saved paths' }).click(options)
  await count(page, 1)
  await page.reload()
  await count(page, 1)
  console.log('PASS Gemini encrypted storage, cross-tab merges, reloads, empty-access view, streaming and clear')
}

async function checkBranching(context) {
  const page = await context.newPage()
  await page.goto(chatURL + ids[4])
  await page.locator(panelSelector).waitFor({ ...options, state: 'attached' })
  const launcher = page.getByRole('button', { name: 'Open Nodea Tree', exact: true })
  if (await launcher.isVisible()) await launcher.click(options)
  await count(page, 2)
  await page.locator('main').evaluate(main => {
    for (const [id, role] of [['u0', 'user'], ['a0', 'assistant'], ['u1', 'user'], ['a1', 'assistant']]) {
      const turn = document.createElement('section')
      const message = document.createElement('div')
      message.dataset.messageId = id
      message.dataset.messageAuthorRole = role
      message.textContent = 'Native message ' + id
      turn.appendChild(message)
      main.appendChild(turn)
      if (id !== 'u1') continue
      const edit = document.createElement('button')
      edit.setAttribute('aria-label', 'Edit message')
      edit.textContent = 'Edit'
      edit.addEventListener('click', () => {
        const editForm = document.createElement('div')
        const field = document.createElement('textarea')
        const send = document.createElement('button')
        send.textContent = 'Send'
        send.addEventListener('click', () => {
          const result = document.createElement('output')
          result.id = 'fixture-fork-result'
          result.textContent = field.value
          editForm.replaceWith(result)
        })
        editForm.append(field, send)
        turn.appendChild(editForm)
      })
      turn.appendChild(edit)
    }
    const unrelated = document.createElement('textarea')
    unrelated.id = 'fixture-unrelated-editor'
    unrelated.value = 'Other editor draft'
    main.appendChild(unrelated)
  })
  await chooseView(page, 'Outline')
  await page.locator(panelSelector).getByText('Answer step 0', { exact: true }).click(options)
  const composer = page.locator('#prompt-textarea')
  await composer.fill('Branch on this reply')
  await composer.press('Shift+Enter')
  assert.equal(await page.locator('#fixture-fork-result').count(), 0)
  await composer.fill('Branch on this reply')
  await composer.press('Enter')
  await page.locator('#fixture-fork-result').filter({ hasText: /^Branch on this reply$/ }).waitFor(options)
  assert.equal(await page.locator('#fixture-unrelated-editor').inputValue(), 'Other editor draft')
  console.log('PASS ChatGPT branch send targets its edit field and leaves other editors alone')
}

async function main() {
  const temp = await fs.realpath(os.tmpdir())
  const root = await fs.mkdtemp(path.join(temp, 'nodea-browser-test-'))
  const extension = path.join(root, 'extension')
  await fs.mkdir(extension)
  const manifestFile = path.join(extension, 'manifest.json')
  const background = path.join(extension, 'src/background.js')
  const manifest = require(path.join(source, 'manifest.json'))
  for (const directory of ['src', 'icons']) {
    await fs.cp(path.join(source, directory), path.join(extension, directory), { recursive: true })
  }
  const freshInstall = process.argv.includes('--fresh')
  await fs.writeFile(manifestFile, JSON.stringify(freshInstall ? manifest : { ...manifest, version: '0.3.5' }))
  if (!freshInstall) await fs.writeFile(background, 'chrome.runtime.onInstalled.addListener(() => {})')
  let context
  try {
    context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
      channel: process.env.NODEA_BROWSER_BIN ? undefined : 'chromium',
      executablePath: process.env.NODEA_BROWSER_BIN,
      viewport: { width: 1280, height: 720 },
      headless: true,
      chromiumSandbox: true,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension,
        '--disable-background-networking', '--no-first-run'],
    })
    let worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', options)
    if (!freshInstall) {
      const old = worker
      await old.evaluate(() => chrome.storage.local.set({
        nx_session: 'obsolete-session', nx_import: 'obsolete-import',
        nx_colors_other: { node: 'purple' },
        'nx-gemini-tree:legacy': { id: 'legacy', name: 'Old fixture', nodes: [{ id: 'test', content: 'synthetic legacy message' }] },
      }))
      await fs.copyFile(path.join(source, 'src/background.js'), background)
      await fs.writeFile(manifestFile, JSON.stringify(manifest))
      await old.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50))
      worker = null
      for (let attempt = 0; attempt < 80 && !worker; attempt++) {
        for (const candidate of context.serviceWorkers()) {
          try {
            const version = await candidate.evaluate(() => chrome.runtime.getManifest().version)
            if (version === manifest.version) { worker = candidate; break }
          } catch (_) {
            // The old worker can stop while the new version starts.
          }
        }
        if (!worker) await wait(100)
      }
      assert.ok(worker, 'Upgraded extension service worker must start')
      assert.equal(new URL(worker.url()).host, new URL(old.url()).host)
      for (let i = 0; i < 60; i++) {
        const stored = await worker.evaluate(() => chrome.storage.local.get(null))
        if (!stored.nx_session && !stored.nx_import && !stored['nx-gemini-tree:legacy']) {
          assert.deepEqual(stored.nx_colors_other, { node: 'purple' })
          break
        }
        assert.ok(i < 59, 'Upgrade must remove obsolete data and migrate the legacy Gemini path')
        await wait(100)
      }
      assert.deepEqual(await readEncryptedStore(worker, 'legacy'), { encrypted: true, iv: 12, extractable: false })
      console.log('PASS same-ID upgrade migrates Gemini data and clears retired website session and import')
    }

    await installRoutes(context)
    const page = await context.newPage()
    const errors = []
    context.on('page', tab => tab.on('pageerror', error => errors.push(error.message)))
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('https://claude.ai/chat/' + ids[0])
    await page.getByRole('button', { name: 'Allow chat access' }).waitFor(options)
    assert.equal(claudeRequests, 0)
    await page.getByRole('button', { name: 'Allow chat access' }).click(options)
    await count(page, 1)
    await chooseView(page, 'Outline')
    await page.locator(panelSelector).getByText('Initial answer', { exact: true }).waitFor(options)
    claudeText = 'Changed answer'
    await page.locator(panelSelector).getByText('Changed answer', { exact: true }).waitFor(options)
    console.log('PASS Claude renders account-free after affirmative consent and notices same-length edits')

    const spa = await context.newPage()
    await spa.goto(chatURL + ids[1])
    await spa.evaluate(pathname => history.pushState(null, '', pathname), '/c/' + ids[2])
    await count(spa, 1)
    await chooseView(spa, 'Outline')
    await spa.locator(panelSelector).getByText('Prompt 3333 Step', { exact: true }).waitFor(options)
    assert.equal(await spa.locator(panelSelector).getByText('Prompt 2222 Step', { exact: true }).count(), 0)
    await spa.evaluate(pathname => history.pushState(null, '', pathname), '/c/' + ids[3])
    await count(spa, 180)
    await spa.evaluate(() => history.pushState(null, '', '/'))
    await waitForDock(spa, false)
    console.log('PASS slow responses cannot overwrite a different chat, 180 nodes render, and leaving chat releases layout')

    const chat = await context.newPage()
    await chat.goto(chatURL + ids[2])
    await count(chat, 1)
    await checkCurrentTranscript(context)
    await checkVisibilityAndDrag(chat, worker)
    await checkBranching(context)
    await checkGemini(context, worker)
    await page.getByTitle('View mode').click(options)
    const beforePause = claudeRequests
    await page.getByRole('button', { name: 'Pause chat access' }).click(options)
    await page.getByRole('button', { name: 'Allow chat access' }).waitFor(options)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await wait(200)
    assert.equal(claudeRequests, beforePause)
    assert.deepEqual(errors, [])
    console.log('PASS pausing consent prevents further chat reads and browser reports no page errors')

    const other = await chromium.launchPersistentContext(path.join(root, 'other-profile'), {
      channel: process.env.NODEA_BROWSER_BIN ? undefined : 'chromium',
      executablePath: process.env.NODEA_BROWSER_BIN,
      headless: true,
      chromiumSandbox: true,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension, '--no-first-run'],
    })
    try {
      const second = other.serviceWorkers()[0] || await other.waitForEvent('serviceworker', options)
      assert.equal(await second.evaluate(async () => (await chrome.storage.local.get('nx_chat_access_v1')).nx_chat_access_v1), undefined)
      assert.equal((await readEncryptedStore(second, 'gemini-test')).encrypted, false)
      console.log('PASS a separate browser profile inherits neither consent nor saved paths')
    } finally {
      await other.close()
    }
  } finally {
    if (context) await context.close()
    if (path.dirname(await fs.realpath(root)) === temp) {
      await fs.rm(root, { recursive: true, force: true })
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
