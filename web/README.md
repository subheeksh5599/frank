# Lue web

The Lue site and the browser console, in one Next.js app.

- `/`: the landing page.
- `/dashboard`: the console. It covers keys, compose, inbox, report and moderation.

The console makes and holds every key in this browser, in `localStorage`. It seals real hybrid QoreSeal envelopes (ML-KEM-1024 + X25519) and signs with ML-DSA-87. It reads the live block height from the QoreChain testnet REST API at `https://api-testnet.qore.host`. That height decides whether a report falls inside its epoch's window.

The epochs and reports contracts are not deployed yet, so for now the console computes each verdict in the browser. The console header says this too.

## Run

```bash
npm install
npm run dev      # http://localhost:4180
npm test         # protocol tests (node --test)
npm run build
```

## Layout

| Path | What it is |
| --- | --- |
| `src/lib/lue/protocol.ts` | Frank, open, report, sealed report, epoch keys, seed forgery check |
| `src/lib/console/store.ts` | Console state, persistence, live chain reads |
| `src/app/dashboard/*` | Console pages |
| `src/components/console/ui/*` | Console UI primitives |
| `src/lib/content.ts` | Landing copy |
| `scripts/assets/*` | Scripts that re-letter and render the landing artwork |

## Credits

- Landing page structure and artwork come from the Lunar site ([Venkat5599/NR](https://github.com/Venkat5599/NR)). The scripts in `scripts/assets/` re-letter that artwork for Lue.
- Console primitives are adapted from [shadcn-dashboard-landing-template](https://github.com/shadcnstore/shadcn-dashboard-landing-template) (MIT; see `src/components/console/ui/LICENSE-shadcn-template`), which builds on [shadcn/ui](https://ui.shadcn.com) and [Base UI](https://base-ui.com).
- Libraries:
  - [`@qorechain/qoreseal`](https://www.npmjs.com/package/@qorechain/qoreseal) for envelopes.
  - [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) for ML-DSA-87.
  - [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) for hashing.
  - [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [zustand](https://github.com/pmndrs/zustand), [PixiJS](https://pixijs.com), [Motion](https://motion.dev), [Lucide](https://lucide.dev) icons.
- Fonts:
  - EB Garamond (SIL OFL).
  - PP Neue Montreal, carried over from the original site.
