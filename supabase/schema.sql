-- Small Cozy Home: pin backend
-- Run this once in Supabase → SQL Editor → New query → Run.
-- It is safe to run again, and running it again applies later additions.

-- ── Pins ──────────────────────────────────────────────────────────────
create table if not exists public.pins (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  title         text not null check (char_length(title) between 3 and 100),
  description   text not null check (char_length(description) between 20 and 500),
  -- Optional longer write-up shown on the pin page. Plain text; blank lines start new paragraphs.
  content       text check (content is null or char_length(content) <= 20000),
  image_url     text not null,
  image_alt     text check (image_alt is null or char_length(image_alt) <= 300),
  image_width   integer check (image_width is null or image_width > 0),
  image_height  integer check (image_height is null or image_height > 0),
  -- Where the pin sends people (a product, a guide, another site). Optional.
  link          text,
  category      text not null check (category in (
                  'living-room','bedroom','kitchen','bathroom','entryway','small-spaces',
                  'home-office','diy-decor','outdoor','seasonal','renter','laundry-mudroom',
                  'dorm-college','organization-storage')),
  tags          text[] not null default '{}',
  status        text not null default 'published' check (status in ('draft','published')),
  -- Filled in by the agent after it posts the pin to Pinterest.
  pinterest_url text,
  source        text not null default 'ai-agent',
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Generated columns only accept immutable functions, and array_to_string() is
-- not marked immutable. For text[] the result never varies, so this wrapper is safe.
create or replace function public.pins_tags_text(tags text[]) returns text
language sql immutable parallel safe set search_path = ''
as $$ select array_to_string(tags, ' ') $$;

-- Thin pins (no write-up and a short description) stay out of search and the
-- sitemap. The pin page and /sitemap.xml both read this one column.
alter table public.pins add column if not exists indexable boolean
  generated always as (
    (content is not null and char_length(btrim(content)) >= 150)
    or char_length(description) >= 120
  ) stored;

-- Full-text search over title, description, tags and write-up.
alter table public.pins add column if not exists fts tsvector
  generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
    setweight(to_tsvector('english', public.pins_tags_text(tags)), 'B') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'C')
  ) stored;

-- The same title or description twice is duplicate content, and also what a
-- retry after a timeout looks like. The API turns these into a clear 409.
create unique index if not exists pins_title_unique       on public.pins (lower(btrim(title)));
create unique index if not exists pins_description_unique on public.pins (lower(btrim(description)));

create index if not exists pins_feed_idx     on public.pins (status, published_at desc);
create index if not exists pins_category_idx on public.pins (category, status, published_at desc);
create index if not exists pins_tags_idx     on public.pins using gin (tags);
create index if not exists pins_sitemap_idx  on public.pins (status, indexable, updated_at desc);
create index if not exists pins_fts_idx      on public.pins using gin (fts);

-- Keep updated_at and published_at honest without trusting the client.
create or replace function public.pins_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;

drop trigger if exists pins_touch on public.pins;
create trigger pins_touch before insert or update on public.pins
for each row execute function public.pins_touch();

-- Published pins per board. Counted here because the API returns at most 1,000
-- rows per request, which would make a count done by the site wrong after that.
create or replace view public.pin_category_counts with (security_invoker = true) as
  select category, count(*)::int as pins
  from public.pins
  where status = 'published'
  group by category;

-- ── Permissions ───────────────────────────────────────────────────────
-- Spelled out rather than relying on the project's default privileges.
grant usage on schema public to anon, authenticated, service_role;
revoke all on public.pins, public.pin_category_counts from anon, authenticated;
grant select on public.pins, public.pin_category_counts to anon, authenticated;
grant select, insert, update, delete on public.pins to service_role;
grant select on public.pin_category_counts to service_role;

-- ── Row level security ────────────────────────────────────────────────
-- The site's server uses the service-role key, which bypasses RLS. This
-- policy only matters if the anon key is ever used: it can read published
-- pins and nothing else.
alter table public.pins enable row level security;

drop policy if exists "Published pins are public" on public.pins;
create policy "Published pins are public" on public.pins
  for select to anon, authenticated using (status = 'published');

-- ── Image storage ─────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pins', 'pins', true, 10485760, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do nothing;
