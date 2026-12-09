# SnapServe web app

The React single-page app for SnapServe. See the root `README.md` for the product and architecture,
and `CONTRIBUTING.md` for how to work in this repo.

## Commands

```bash
bun install
bun run dev         # Vite dev server on http://localhost:5173
bun run lint        # Biome (CI mode)
bun run type-check  # TypeScript, strict
bun run build       # type-check and production build
```

## Where things live

- `src/index.css`: design tokens (colour, radius, elevation, type scale) for light and dark themes.
- `src/components/ui/`: shadcn/ui components adapted to the tokens.
- `src/components/layout/`: the app shell (header, footer, theme toggle).
- `src/components/states/`: empty, error and loading patterns.
- `src/app/`: router, theme provider and role-aware navigation.
- `src/pages/`: route components.

In development, `/dev/style-guide` shows every token and component in both themes. The route is
not registered in production builds.

Sign-in, pro search and booking are not built yet; their pages are placeholders until those
features land.
