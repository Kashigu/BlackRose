# BlackRose Web Playground (`web` branch)

This branch hosts the **Black & Rose** browser playground for [BlackRose](https://github.com/Kashigu/BlackRose), deployed automatically to **[kashigu.github.io/BlackRose](https://kashigu.github.io/BlackRose/)**.

Keeping the web UI on this orphan branch ensures that cloning or installing from `master` includes only the BlackRose language & CLI.

## How Deployment Works
- GitHub Actions ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) checks out this `web` branch alongside the compiler source from `master` into `_compiler/`.
- `scripts/build-web.js` compiles `webEntry.ts` + `_compiler/src/` into `web/blackrose.bundle.js`.
- Both compiler tests and web playground tests (`tests/web_suite.ts`) run before publishing to GitHub Pages.

## Local Development
```bash
git clone --branch master https://github.com/Kashigu/BlackRose.git _compiler
npm --prefix _compiler ci
node scripts/build-web.js
node web/server.js
```
