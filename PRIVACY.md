# Nodea Tree privacy policy

This policy applies to Nodea Tree version 0.3.9. Contact the Nodea developer at **nodea.ai@gmail.com** for support, privacy questions, or data requests.

## What the extension uses

- When you select **Allow chat access**, Nodea Tree reads your open Claude, ChatGPT, or Gemini conversation to display its messages and paths. On Claude and ChatGPT it requests the active conversation over HTTPS using your existing chat-site session. On ChatGPT it holds that service's session token in memory for those requests. Gemini conversations are read from the visible page.
- When you choose to navigate or create a branch on Claude or ChatGPT, the extension uses that chat site's controls. Prompts you submit go to that chat service under your existing account.
- The extension saves its access preference, view settings, launcher position and visibility, and node colors in your browser profile. Viewed Gemini paths, including message text, are stored with AES-GCM encryption in the extension's local database and restored when Gemini displays the conversation again. The encryption key stays in that profile. Claude and ChatGPT trees are fetched from the chat site when needed.

The extension uses this information to draw and operate the conversation map. It sends no chat content or session details to the Nodea developer. It has no Nodea sign-in, cloud sync, analytics, or advertising. The chat services' own privacy policies apply to the services they provide.

## Your choices

Choose **Pause chat access** in the panel's view menu to stop reading chats. Use **Clear saved paths** in Gemini to remove the saved paths for the open conversation. The current path can be saved again while access is enabled. The extension keeps local paths until you clear them or uninstall. Launcher and view settings saved in a chat site's browser storage can be cleared in Chrome's site settings.

The old hosted Nodea web app has closed. To request a copy or deletion of a previous Nodea account and its data, email **nodea.ai@gmail.com** from the address associated with that account so we can verify the request. Existing account data and uploads are separate from the extension's browser storage and may remain available for these requests. If you email us for help, we use your email and message to respond and resolve your request.

Nodea Tree's use of information received from Chrome APIs follows the Chrome Web Store User Data Policy, including its Limited Use requirements. [Chrome Web Store Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use/)
