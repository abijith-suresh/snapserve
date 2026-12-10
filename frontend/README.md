# SnapServe web app

The React single-page app for SnapServe. See the root `README.md` for the product and architecture,
and `CONTRIBUTING.md` for how to work in this repo.

## Commands

```bash
bun install
bun run dev         # Vite dev server on http://localhost:5173
bun run lint        # Biome (CI mode)
bun run type-check  # TypeScript, strict
bun run test        # Vitest + Testing Library, API stubbed with MSW
bun run build       # type-check and production build
```

## Where things live

- `src/index.css`: design tokens (colour, radius, elevation, type scale) for light and dark themes.
- `src/components/ui/`: shadcn/ui components adapted to the tokens.
- `src/components/layout/`: the app shell (header, footer, theme toggle).
- `src/components/states/`: empty, error and loading patterns.
- `src/app/`: router, theme provider and role-aware navigation.
- `src/pages/`: route components.
- `src/features/auth/`: log in, sign up, route guards, the account menu and the shared form fields.
- `src/features/pro/`: pro onboarding, the Services and Profile pages, and the offering form with
  its live preview.
- `src/shared/api/`: the API client (`client.ts`), the in-memory session (`session.ts`) and the
  generated OpenAPI spec and types (`generated/`, never edited by hand).

In development, `/dev/style-guide` shows every token and component in both themes. The route is
not registered in production builds.

Pro search and booking are not built yet; their pages are placeholders until those features land.
The pro side's onboarding, services and profile are built.
