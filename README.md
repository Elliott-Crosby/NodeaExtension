# Nodea Tree — Branch Maps for Claude, ChatGPT & Gemini

A Chrome (Manifest V3) extension that surfaces an AI chat's **hidden branch tree** as a
Nodea-style conversation map docked on the right of the page — on `claude.ai`,
`chatgpt.com`, and `gemini.google.com`. This is the acquisition wedge described in the
vault note *Browser Extension — Tree for AI Chats*.

Every time you edit a prompt or retry a response, Claude and ChatGPT fork a branch in
their own backends — but they only show a tiny `‹ 2/3 ›` pager. This extension reads that
tree and draws it in the browser. Nodea Tree uses your existing chat-site session
after you enable chat access in the panel. It has no Nodea account.

## Per-host support

| Host | Read (visualize) | Branch-write | How the tree is read |
|---|:--:|:--:|---|
| **Claude** (`claude.ai`) | ✅ | ✅ | Claude's conversation API (full tree, with your session) |
| **ChatGPT** (`chatgpt.com`, `chat.openai.com`) | ✅ | Legacy transcript | Conversation mapping API with a fallback for currently rendered turns |
| **Gemini** (`gemini.google.com`) | ✅ | — | Visible DOM path plus locally preserved viewed drafts (Gemini exposes no branch API) |

Each host is one **adapter** under `src/adapters/`; everything else is host-agnostic. The
adapter turns whatever the host exposes into the renderer's flat node shape
(`{ id, parent_id, role, content, created_at }`). Branch-**writing** (jump-to-node,
fork-from-node) needs a `*-write.js` driver. Claude and ChatGPT's legacy transcript support
branching. ChatGPT's newer transcript supports mapping and jumping to turns on the displayed branch, including turns loaded while scrolling.
When the ChatGPT conversation API is unavailable, scroll through the chat to load more of its turns.

## What it does (v1)

- Reads the full conversation tree from Claude's own API (read-only, with your cookies).
- Renders a chat-colored canvas with subtle dots, zoomable cards, and active-path highlighting.
- Tree, Outline, and Full views with a 272 px default dock, drag-to-resize, and a map reset.
- Per-node colors (saved per conversation via `chrome.storage`).
- Gemini restores viewed paths from encrypted storage in your browser profile
  and offers a per-conversation **Clear saved paths** control.
- Collapse to the draggable logo. Click it or press Enter to reopen the tree,
  and use the arrow keys to move it when focused. Right-click the logo to hide
  it across collapsed tabs on that chat site. The Chrome toolbar button reopens
  the tree and restores the logo. The dock gives native chat dialogs and ChatGPT
  file viewers their space while they're open.

## How to test (no localhost — load unpacked)

1. Open `chrome://extensions`.
2. Toggle **Developer mode** (top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Open a conversation on any supported host:
   - `claude.ai` or `chatgpt.com` — edit/retry a message first to create branches.
   - `gemini.google.com` — any chat (the thread renders as a linear tree).
5. Choose **Allow chat access** in the panel. The toolbar icon toggles the dock.
   Use **Pause chat access** in the view menu to stop reading chats.

After editing any file: click **↻ reload** on the extension card in `chrome://extensions`,
then refresh the host tab.

**Debugging:** content-script logs (`[Nodea Tree] …`) show in the normal page DevTools
console (F12 on the host tab). Service-worker logs are behind the "service worker"
link on the extension card.

## ⚠️ The files that need live recon

Everything except the `src/adapters/*` files is host-agnostic. Each adapter targets a
**reverse-engineered, not official** shape — verify against the live site before trusting
it. If a shape drifted, only that one adapter changes; the renderer and panel
don't. (`node test/adapters.test.mjs` proves the logic against fixtures, but can't catch a
live drift.)

**Claude** — `src/adapters/claude.js`:
```
GET /api/organizations/{org}/chat_conversations/{convId}?tree=True&rendering_mode=messages
→ { chat_messages: [ { uuid, parent_message_uuid, sender, text|content, created_at } ], current_leaf_message_uuid }
```
Adjust `normalize()` / `extractText()` / `senderToRole()` if `parent_message_uuid`,
`sender`, `text`/`content`, or `current_leaf_message_uuid` differ.

**ChatGPT** — `src/adapters/chatgpt.js`:
```
GET /api/auth/session            → { accessToken }
GET /backend-api/conversation/{id}  (Authorization: Bearer <accessToken>)
→ { title, current_node, mapping: { <id>: { message: { author:{role}, content:{parts|text}, create_time }, parent, children } } }
```
Adjust `normalize()` / `extractText()` / `roleOf()` if the `mapping` node shape differs.

**Gemini** — `src/adapters/gemini.js` (DOM, no API). Confirm `<conversation-container>`
holds `<user-query>` (`.query-text`) + `<model-response>` (`message-content .markdown`).
If tag/class names changed, update the selector lists in `pickText()` / `parse()`.

## File map

| File | Role |
|---|---|
| `manifest.json` | MV3 manifest; one content-script block per supported chat service |
| `src/util.js` | Constants + pure functions ported verbatim from Nodea's `TreePanel` (title/summary gen, `buildPairs`, layout, active-path) |
| `src/adapters/claude.js` | **Host adapter** — fetch + normalize Claude's tree (API). |
| `src/adapters/claude-write.js` | Claude write driver — jump-to-node + fork-from-node via Claude's native UI |
| `src/adapters/chatgpt.js` | **Host adapter** — fetch + normalize ChatGPT's `mapping` tree (API + bearer token). Read-only. |
| `src/adapters/gemini.js` | **Host adapter** — parse Gemini's conversation from the DOM (no API). Read-only. |
| `src/tree.js` | Canvas renderer — grid, edges, node cards, pan/zoom/fit |
| `src/panel.js` | Panel shell — header, view toggle, outline, color menu, and collapse/resize |
| `src/content.js` | Orchestrator — mount, fetch, SPA-navigation + poll refresh |
| `src/background.js` | Toolbar toggle and cleanup of retired website data on upgrade |
| `src/gemini-cache.js` | Extension-local encrypted Gemini paths and upgrade migration |
| `src/theme.css` | Scoped `--nx-*` tokens mirroring `globals.css` (light + dark) |

## Write features (Version B — validated 2026-06-02 on live Claude)

Driven by `src/adapters/claude-write.js`. Everything uses Claude's OWN native controls,
so every branch created is a real Claude conversation in Claude's backend (the same tree
the reader renders). DOM contract verified live:

- **Click a node → go to that spot.** Walks the version pager (`Previous/Next version`)
  top-down to display that branch, then scrolls + flashes the message.
- **Branch from a node.** Select a node → the composer appears in the panel → type a prompt
  → **Branch ↳**. If the node has a child, it edits that child (native fork = new sibling
  continuation); if it's a leaf, it sends via the composer. Then the tree refreshes.

Known limits: nodes are matched by message text + depth (Claude exposes no message UUID in
the DOM), so **assistant-retry siblings** (identical user text) and exact-duplicate prompts
aren't individually addressable yet. User-edit branches work.

## Offline tests

`node test/adapters.test.mjs` loads each adapter in a `node:vm` sandbox with mocked
globals and asserts the normalization logic against representative payloads — ChatGPT's
`mapping` tree (with a real branch + system/tool/hidden nodes that must be dropped and
re-linked) and a Gemini stub DOM — then runs the output through `buildPairs` to confirm
the branch structure survives into the renderer. It also validates the manifest. This
proves the logic. The browser test also checks upgrade, layout, keyboard controls,
navigation races, and cache behavior against synthetic chat-site fixtures. See
`STORE-SUBMISSION.md` for how to run it and what still needs live verification.

## Not yet (deliberately)

- **Gemini branch-writing.** In-place
  branching is not technically available because Gemini exposes neither a true branch
  API nor a branchable conversation tree for the extension to drive.
- **Unseen Gemini branches.** Gemini exposes only the path/draft currently rendered in
  the DOM. The adapter preserves and merges every path the user views, including across
  reloads, but it cannot discover alternatives the user has never opened in Gemini.
- **Grok / Copilot / others** — each is a new adapter under `src/adapters/`; Claude,
  ChatGPT, and Gemini prove the API-tree and DOM patterns.
