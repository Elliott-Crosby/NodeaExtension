# Chrome Web Store submission

Prepare v0.3.9 for the existing Nodea Tree item. Keeping the same item lets Chrome
deliver the release to existing users and keeps their extension storage.

## Package

Run the adapter tests, then package just the manifest, icons, and scripts.
From the extension directory:

~~~powershell
node test/adapters.test.mjs
Compress-Archive -Path manifest.json, icons, src -DestinationPath nodea-tree-0.3.9.zip
~~~

Check that the manifest is at the archive root. Run `node test/browser-smoke.cjs`
with Playwright available. The test creates isolated Chromium profiles and uses
synthetic chat pages. Set `NODEA_BROWSER_BIN` for an installed Chromium browser
that supports unpacked extensions, or install Playwright's Chromium.

## Store listing

**Single purpose**

> Show branch maps for Claude and ChatGPT and visualize the current Gemini
> conversation path.

**Detailed description**

> Nodea Tree turns your open AI conversation into a visual map inside Claude,
> ChatGPT, or Gemini. Select Allow chat access to start. No separate Nodea
> account is required.
>
> Explore available branches in Claude and ChatGPT and click cards to jump to
> messages on the displayed path. Native branch editing is available on Claude
> and supported legacy ChatGPT transcripts. Gemini maps the displayed
> conversation and lets you revisit encrypted, locally saved paths.
>
> Switch between Tree, Outline, and Full views. Compact cards expand on hover
> and nearby cards move to make room. Zoom, pan, resize, color nodes, and
> collapse to a draggable logo. The toolbar button brings the panel back.
>
> Nodea uses your existing chat-site session. Conversation content stays
> between your browser and the chat provider. Choose Pause chat access in the
> view menu to stop reading conversations.
>
> Independent extension. Not affiliated with Anthropic, OpenAI, or Google.

Privacy policy URL: https://github.com/Elliott-Crosby/NodeaExtension/blob/main/PRIVACY.md

Official URL and homepage: https://elliott-crosby.github.io/NodeaExtension/

Support URL: https://github.com/Elliott-Crosby/NodeaExtension/blob/main/SUPPORT.md

The official website is published from `docs/` using GitHub Pages and verified
in Google Search Console. Keep the verification meta tag in `docs/index.html`.

Remove the retiring domain association and promotional content that depicts the
retired Nodea login, import flow, or web app.

## Privacy practices

- **storage** saves the chat-access choice and per-conversation colors. On
  upgrade it removes obsolete website data and migrates old Gemini paths into
  the encrypted extension database.
- **claude.ai** reads the user's Claude conversation and supports user-initiated
  navigation and branching in Claude.
- **chatgpt.com / chat.openai.com** reads the user's ChatGPT conversation and
  supports user-initiated navigation. Branch editing uses ChatGPT's legacy transcript.
- **gemini.google.com** reads the visible conversation path to draw its map.
- Disclose that the extension handles conversation content and uses the chat
  site's existing authentication for its own requests. Explain local storage
  and distinguish chat-site requests from the removed Nodea account flow.
  Match the dashboard declarations to the published policy.
- Keep the listing and the in-extension **Allow chat access** disclosure in
  sync. The latter appears before the extension reads a conversation. [Chrome
  disclosure requirements](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)
- All executed extension code ships in the ZIP. Keep hosted pages, APIs, and
  package dependencies free of executable code loaded by the extension.
  [Manifest V3 requirements](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)

## Reviewer notes

> Open a conversation in Claude, ChatGPT, or Gemini and select **Allow chat
> access**. In Claude or ChatGPT, edit or retry a message in the chat site to
> create a branch. In Gemini, open another draft, then reload. Use **Clear saved
> paths** to clear the cache for that conversation. Collapse the panel, drag
> the logo, and click it to reopen the tree. Right-click to hide the logo and
> use the extension's toolbar action to bring the tree back.

## Chat provider terms

The full-tree Claude and ChatGPT adapters use the chat sites' internal web
endpoints. OpenAI restricts automated or programmatic extraction. Anthropic
restricts automated access outside authorized use. Confirm permission for those
integrations before distribution. Passing Chrome review would leave those
provider requirements in place. [OpenAI Terms of Use](https://openai.com/policies/terms-of-use/)
· [Anthropic Consumer Terms](https://www.anthropic.com/legal/consumer-terms)
· [Google Terms](https://policies.google.com/terms)

## Before the domain handoff

Keep both old hostnames under your control while the release rolls out.
Chrome can defer installation on devices still using the old build. Confirm how
legacy installations will be handled before handing over either hostname.
