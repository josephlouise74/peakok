# Hiragana Click Quiz

A minimalist, mobile-first hiragana quiz with forced and random practice modes, timers, hints, reverse mode, local best scores, and dark mode. The app runs entirely in the browser and stores preferences in `localStorage`.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Build and lint

```bash
npm run lint
npm run build
npm run start
```

## Deploy

### Vercel

Import the repository into Vercel. Vercel detects the Next.js app automatically. No environment variables are required.

### Netlify

`netlify.toml` builds the static export and publishes the `out` directory:

```toml
[build]
  command = "npm run build"
  publish = "out"
```

Connect the repository in Netlify and deploy. Because all state is stored in `localStorage`, the static site works without a backend.

## Notes

- Best scores are stored per mode, order, timer, reverse, and hint combination.
- Practice mode counts up but never updates best scores.
- The app uses `Noto Sans JP` through `next/font` with local system fallbacks.
