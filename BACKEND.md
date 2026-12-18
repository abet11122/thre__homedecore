# Pin backend

The site is now a Pinterest-style feed of **pins** stored in **Supabase**. An AI agent
creates pins through a small authenticated API; the site shows them immediately (pages
are cached at Vercel's CDN for 5–10 minutes).

```
AI agent ──POST /api/pins/──▶ Astro on Vercel ──▶ Supabase (pins table + "pins" image bucket)
                                   │
visitors ◀── /, /pin/<slug>/, /category/<board>/, /search/, /rss.xml, /sitemap.xml
```

You can also write, edit and delete posts by hand at **`/admin/`** (section 6).

## 1. One-time setup

1. Create a free project at <https://supabase.com>.
2. In the project, open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql)
   and click **Run**. This creates the `pins` table, its indexes and security policy, and a
   public `pins` storage bucket for images.
3. Open **Project Settings → API Keys** and copy the **secret** key (`sb_secret_…`, or the older
   **service_role** key). Copy the **Project URL** too. Do not use the publishable or anon key.
4. Generate an API key for your agent:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
5. Put the three values in `.env` (local) **and** in Vercel → Project → Settings →
   Environment Variables (production), then redeploy:
   ```
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=eyJ...
   PINS_API_KEY=<the key from step 4>
   ```

The service-role key and `PINS_API_KEY` are secrets. Never put them in code, in Git, or in
a browser.

## 2. API for the AI agent

Base URL: `https://www.smallspaceorganizationidea.site`
Every write needs the header `Authorization: Bearer <PINS_API_KEY>`.
**Paths end with a slash** (`/api/pins/`). Without it you get a 308 redirect.

### Create a pin: `POST /api/pins/`

```bash
curl -X POST https://www.smallspaceorganizationidea.site/api/pins/ \
  -H "Authorization: Bearer $PINS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Sage green kitchen with open oak shelves",
    "description": "A small kitchen in soft sage with brass pulls and two oak shelves that keep everyday dishes in reach.",
    "content": "The sage hides splashes and ...\n\n![Open oak shelves with white plates](https://example.com/generated/shelves.png)\n\n## How to copy it\n\n1. Pick a grey-green.\n2. ...",
    "category": "kitchen",
    "tags": ["sage green", "open shelving", "small kitchen"],
    "image_url": "https://example.com/generated/abc.png",
    "rehost_image": true,
    "image_alt": "Sage green kitchen cabinets with two oak shelves and brass handles",
    "image_width": 1000,
    "image_height": 1500,
    "link": "https://example.com/product",
    "status": "published"
  }'
```

Returns `201` with `{ "pin": {...}, "url": "https://…/pin/sage-green-kitchen-with-open-oak-shelves/" }`.

| Field | Required | Notes |
|---|---|---|
| `title` | yes | 3–100 characters. The slug is generated from it. |
| `description` | yes | 20–500 characters. Used as the meta description and in the feed. |
| `category` | yes | One of: `living-room`, `bedroom`, `kitchen`, `bathroom`, `entryway`, `small-spaces`, `home-office`, `diy-decor`, `outdoor`, `seasonal`, `renter`, `laundry-mudroom`, `dorm-college`, `organization-storage` |
| `image_url` *or* `image_base64` | one of them | `image_base64` may be a `data:image/png;base64,…` URL or raw base64. JPEG, PNG, WebP and AVIF. **Keep it under 3 MB:** Vercel rejects any request over 4.5 MB, and base64 adds a third. For bigger images use `image_url` with `rehost_image`, which handles up to 10 MB. |
| `rehost_image` | no | `true` copies `image_url` **and every photo inside `content`** into Supabase Storage. **Use it for AI image links that expire.** If one photo can't be fetched, the whole pin is refused, so a post never goes live with a hole in it. |
| `content` | no | The article on the pin page, with as many as 30 more photos. At most 20,000 characters. Format: see below. |
| `image_alt` | no | Describe the picture for screen readers. Falls back to the title. |
| `image_width`, `image_height` | no | Measured automatically. Only needed if the image host blocks servers. |
| `tags` | no | Up to 20, lower-cased. |
| `link` | no | Where "Visit" goes. Marked `rel="nofollow sponsored"`. |
| `status` | no | `published` (default) or `draft`. Drafts are hidden from the site. |
| `slug` | no | Set your own. Must be unique, `lower-case-with-dashes`. |
| `pinterest_url` | no | The Pinterest pin URL once the agent has posted it there. |
| `source` | no | Free label, default `ai-agent`. |

Unknown fields are rejected (`422`), so typos don't vanish silently.

### Several photos in one post

`image_url` is the cover: the photo in the feed, on Pinterest and at the top of the post. More photos go
inside `content`, each on a line of its own:

```
Open shelves keep daily dishes in reach and make a narrow kitchen feel wider.

![Two oak shelves with white plates](https://example.com/shelves.png)
![Brass handle on a sage door](https://example.com/handle.png)

## How to copy it

1. Pick a grey-green, not a mint.
2. Keep the shelves **30 cm deep** at most.

See more [small kitchens](/category/kitchen/).
```

- `![what the photo shows](address)` is a photo. Photos directly after each other share a row.
- `## ` starts a heading and `### ` a smaller one. `- ` or `1. ` starts a list item. `**bold**` and `[text](address)` work.
- A blank line starts a new paragraph. Everything else, HTML included, is shown as plain text.
- The server measures each photo and writes its size after the address: `(address "1000x1500")`. Leave that in when you send `content` back.
- Text in the photo descriptions is not counted as article text (see the thin-content guard in section 4).

### Other endpoints

| Method and path | Auth | What it does |
|---|---|---|
| `GET /api/pins/?category=&tag=&q=&limit=30&offset=0` | no | Published pins, newest first. `limit` is at most 100. |
| `GET /api/pins/?drafts=1` | yes | Same, including drafts. |
| `GET /api/pins/<id>/` | yes | One pin by id, drafts included. |
| `PATCH /api/pins/<id>/` | yes | Change any field, for example `{"status":"published"}` or `{"pinterest_url":"https://pinterest.com/pin/…"}`. |
| `DELETE /api/pins/<id>/` | yes | Delete permanently. Returns `204`. |
| `POST /api/upload/?name=green-kitchen` | yes | Body = raw image bytes, at most 4.5 MB (a Vercel limit), JPEG, PNG, WebP or AVIF. Returns `{ "url", "width", "height" }`; use `url` as `image_url`. |

### Errors

JSON `{ "error": "..." }` with: `401` bad or missing key, `404` not found, `409` slug taken, or another pin already has
this title or description (so a retry after a timeout cannot post twice),
`413` image too big, `415` wrong content type, `422` invalid fields (with `issues`),
`503` Supabase not configured.

## 3. What changed on the site

- All 250 old blog posts, post/tag/saved pages and their components were removed.
  `/post/*` and `/tag/*` now 301 to the home page. The old content is still in Git history.
- New pages: `/` (feed), `/pin/<slug>/`, `/category/<board>/`, `/search/?q=` all read from Supabase.
- `/sitemap.xml`, `/rss.xml` and `/llms.txt` are generated from the database.
  `/rss.xml` includes the image, so Pinterest's RSS auto-publish can use it.
- About, contact and legal pages are unchanged and still prerendered.
- `npm run build` is now just `astro build`. The old editorial scripts in `scripts/`
  were written for Markdown posts and no longer apply.

## 4. SEO rules for the agent

These are what decide whether pins rank and whether AdSense approves the site.

| Field | Rule |
|---|---|
| `title` | 40–60 characters, so Google doesn't cut it off. Lead with the search phrase ("Sage green kitchen with open oak shelves", not "Gorgeous kitchen inspo!!"). Every title must be different. |
| `description` | 120–160 characters. It becomes the Google snippet. Say what is in the picture and why it works. |
| `content` | 150+ words under 2–3 `## ` headings: why the look works, how to copy it, and what to watch out for. Add 2–5 photos that each show something new (a detail, another angle, a step). This is what makes a pin page worth indexing. |
| `image_alt` | Describe what is actually in the image in one sentence. No keyword lists. |
| `category` | The room the picture shows. Boards with many related pins rank better than scattered ones. |
| `tags` | 3–6 real search phrases. |
| images | Send `rehost_image: true` or upload with `/api/upload/`. Only images in Supabase Storage are resized for fast loading. External links are served full size and slow the feed down. Portrait 2:3 (1000×1500) suits Pinterest. |

**Automatic thin-content guard:** a pin is `noindex` and left out of `/sitemap.xml` unless it
has `content` with at least 150 characters of text **or** a description of at least 120 characters.
Photos don't count as text. (`isLongEnough` in `src/lib/article.ts`. The `indexable` column the API
returns uses the same limits but does count photo addresses, so it can say `true` for a post with only photos.)

Avoid near-duplicates (the same room with a different colour word). Duplicate,
template-like text was the main problem found in this site's earlier AdSense review. Fewer, better
pins beat volume.

## 5. Built-in SEO

- Every pin page has its own canonical, Open Graph (2:3 image for Pinterest), Rich Pin meta,
  BlogPosting + BreadcrumbList structured data, and one H1.
- "More ideas" links each pin to its neighbours on the same board, so old pins keep their internal links.
- Feed and board pages 2, 3, … canonicalize to themselves, so older pins stay discoverable.
- `/sitemap.xml` lists static pages, boards with pins, and every indexable pin with `lastmod`
  and image entries. Submit it in Google Search Console after the first deploy.
- `/search/` is `noindex`. `/api/` is disallowed in robots.txt.
- The About, Disclosure, Disclaimer, Privacy and Contact pages now say that ideas are made with
  AI tools and that images may be AI-generated. **Check this matches how your agent actually works.**
- Product links show "This link may earn us a commission" and use `rel="nofollow sponsored"`.

## 6. Admin panel: `/admin/`

Sign in at `https://www.smallspaceorganizationidea.site/admin/`.

- **Password:** the value of `ADMIN_PASSWORD` in Vercel, at least 12 characters. If that variable
  is not set, the password is your `PINS_API_KEY`. You stay signed in for 7 days. Changing the
  password signs every browser out.
- **Posts:** everything on the site, including what the AI posted. Filter by category, published
  or draft, and search by word.
- **New post:** choose one photo or several at once. The first is the cover, the rest go into the
  article, where you can add text and headings, move parts up and down, and swap the cover with
  another photo. Photos are shrunk in the browser first, so phone photos work, and JPEG location
  data is removed.
- **If the database is not connected,** the panel says which Vercel value is wrong.

Drafts are only visible in the panel. Public pages are cached, so a change can take 5 to 10 minutes
to show. Deleting a post leaves its photos in Supabase Storage.

The panel uses the same `/api/` endpoints as the agent. A signed-in browser is accepted in place of
the API key, but only for requests that come from the site's own pages (`src/lib/admin.ts`).
