# Solside

Solside is a Windows desktop app for translating English articles into Norwegian Bokmål. Import a public article or paste in your own text, edit the original and translation side by side, and export the finished article as a Word document.

**[Download Solside for Windows (x64)](https://github.com/Lysbringer/Solsiden/releases/latest/download/Solside-Setup-x64.exe)** · [Website](https://solside.gullsky.no) · [Release notes](https://github.com/Lysbringer/Solsiden/releases/latest)

## Install or update

- **New installation.** Download and run `Solside-Setup-x64.exe`. Windows may show a publisher warning because the installer is unsigned.
- **Already installed.** Go to **Innstillinger → Oppdateringer → Se etter oppdateringer**. If an update is available, choose **Last ned oppdatering**, then **Start på nytt for å oppdatere**. Updates keep your saved articles and settings.

## Translate an article

1. Start a **Ny artikkel**. Paste a public article URL and choose **Last inn artikkel**, then review and accept the import. You can also paste text from Word or a webpage into the English column.
2. Translate manually or choose **Oversett med DeepL**. On first use, Solside shows how to connect your DeepL API key. The usage meter shows how many characters you have used.
3. Review the English and Bokmål columns side by side. Click **Lagre** to save the project to your local library, or **Lagre som** to make a separate copy. Solside saves projects only when you tell it to.
4. Open **Ferdig artikkel** to preview the Norwegian article. Choose **Kopier** to copy the formatted article or **Lagre som Word** to save a `.docx` with its pictures. Untranslated text is marked in the preview and omitted from the export.

You can also connect OpenAI, Claude, or Grok under **Innstillinger → Andre AI-tjenester**. **AI Chat** lets you copy a prompt into a chat service and import its reply without an API key in Solside. Translation tools fill empty Norwegian fields and keep text you have already written.

## Help and feedback

The welcome guide opens on first launch and is available again under **Innstillinger → Vis velkomstguiden**. Use **?** to turn on help mode, then click a control to see what it does. Press **Esc** to exit help mode.

Choose **Meld feil eller send forslag** in the sidebar to send feedback. For a bug, include what you were doing and what you expected to happen. Solside sends the name, email address, subject, and message you enter, and uses your email address to send a confirmation. You can also email `lysbringergullsky@gmail.com` with the subject **Solside feedback**.

## Data and privacy

Saved articles and settings live on your computer under `%APPDATA%\Solside`. API keys are stored separately from articles and encrypted using Windows. When you choose a connected translation service, Solside sends it the text needed for that translation.

## Development

Use Windows and Node.js 24, the version used by CI.

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run build
npm.cmd start
```

Developer Edition uses a separate data profile at `%APPDATA%\Solside Developer Edition`. Run `npm.cmd test` for the build and regression suite, including the Windows Electron tests.

[Release process](RELEASING.md) · [Feedback relay setup](docs/feedback-relay.md)
