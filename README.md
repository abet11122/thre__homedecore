# Small Cozy Home

A Pinterest-style feed of home decor ideas at <https://www.smallspaceorganizationidea.site>.
Built with Astro on Vercel. Pins live in Supabase and are created by an AI agent through an API.

**Setup, API reference and SEO rules for the agent: [BACKEND.md](BACKEND.md).**

```
npm install
npm run dev      # needs the three backend values in .env, see .env.example
npm run build
```

| Path | What it is |
|---|---|
| `supabase/schema.sql` | Database table, search, permissions and image bucket |
| `src/pages/api/` | API the agent calls |
| `src/pages/admin/` | Admin panel at `/admin/`: write, edit and delete posts by hand |
| `src/lib/pins.ts` | Validation, queries and image storage |
| `src/pages/` | Feed, pin, board and search pages, plus the legal pages |
| `src/site.ts` | Site name, description and the list of boards |

The earlier Markdown blog was removed in December 2026 and remains in Git history.
`scripts/`, `editorial/` and the audit files in the project root belong to that blog and are no longer used.
