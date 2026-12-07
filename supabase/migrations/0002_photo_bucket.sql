-- 0002_photo_bucket.sql
-- Private bucket for recipe and profile photos. With no storage policies,
-- only the app's server can read or write it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-hub-photos', 'home-hub-photos', false, 10485760,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
