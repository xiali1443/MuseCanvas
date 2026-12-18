# Local launch and optional free static hosting

MuseCanvas is a client-side Vue/TypeScript real-time graphics application.
It needs no application server, account database, purchased domain, music
server or mandatory AI API. Local user image/music bytes and IndexedDB project
files remain in the user's browser unless the user explicitly exports them.
The optional model adapters (introduced in v0.6, expanded in v0.9) require
the owner to configure compatible service endpoints and explicitly confirm
each exact outgoing request. For the song-specific visual path the audio is
decoded and analyzed locally; a bounded numerical profile and user-entered
brief can be sent to the separately approved text endpoint. A subsequent
image request has its own confirmation and sends the approved prompt, not
the original audio. The project renderer animates the validated local image
with real editable effects. No paid account or provider is selected by default;
the local template and local-rule workflows work without either service.

## Local build (Windows, macOS, Linux)

Install Node.js 22.12+ (or a newer supported version). From the project:

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

Open the printed local HTTP URL. For the prebuilt runtime package containing
`dist/`, use `node scripts/preview.mjs`; Windows users can also double-click
`start-preview.cmd`. The preview binds loopback only. Do not double-click
`dist/index.html` as a file:// URL: this Vite application uses ES modules,
workers and local fetches. The separately exported offline HTML music card,
by contrast, is designed for opening directly after final format verification.

## Optional GitHub Pages (public demo)

The public source repository can use GitHub Pages free static hosting under
GitHub Free, subject to the service's published constraints. This document
does **not** claim Pages is enabled, deployed, or live.

1. Build and test the tagged source; the output is `dist/`. Verify both local
   root and nested origin (the project's Vite base is already `./`).
2. In the repository Settings → Pages, choose GitHub Actions as publishing
   source. Use GitHub's official static-site Pages workflow template, with a
   manual run for release control. The workflow needs only standard build
   steps (`npm ci`, `npm run build`) and uploads **only dist/** as the Pages
   artifact. Follow the current official Pages action permissions and deployment
   requirements. Do not include project user media, secrets, private BGM, build
   caches, evidence archives or non-public assets in the deployment.
3. After the workflow reports success, open its actual returned Pages URL.
   Test fresh photo/music import, real audio analysis, WebGL2 scene, a nested
   resource, browser storage, and actual export. An HTTP response is not
   equivalent to a verified application workflow.
4. Note the local-browser storage boundary: a localhost project does not
   automatically appear on an HTTPS Pages origin or a second device. Export a
   portable `.musecanvas` file and import it at the new origin.

For a local-only demo, skip Pages entirely. There is no required server bill.
If publicly sharing the online product, publish only original demo art and
synthesized audio; ensure any externally licensed media is not embedded.

Official documentation checked for the hosting plan:
- [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [GitHub Pages custom workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Vite static deployment](https://vite.dev/guide/static-deploy.html)
