insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'supplier-invoices',
  'supplier-invoices',
  false,
  15728640,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "supplier invoices: admin read"
on storage.objects for select to authenticated
using (bucket_id = 'supplier-invoices' and (select public.is_admin()));

create policy "supplier invoices: admin upload"
on storage.objects for insert to authenticated
with check (bucket_id = 'supplier-invoices' and (select public.is_admin()));

create policy "supplier invoices: admin delete"
on storage.objects for delete to authenticated
using (bucket_id = 'supplier-invoices' and (select public.is_admin()));

create table public.inventory_receipt_attachments (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.inventory_receipts(id) on delete cascade,
  object_path text not null unique check (char_length(object_path) between 1 and 500),
  file_name text not null check (char_length(file_name) between 1 and 240),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size bigint not null check (file_size between 1 and 15728640),
  uploaded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index inventory_receipt_attachments_receipt_idx
  on public.inventory_receipt_attachments (receipt_id, created_at);

alter table public.inventory_receipt_attachments enable row level security;

create policy "inventory receipt attachments: admin read"
on public.inventory_receipt_attachments for select to authenticated
using ((select public.is_admin()));

create policy "inventory receipt attachments: admin insert"
on public.inventory_receipt_attachments for insert to authenticated
with check ((select public.is_admin()) and uploaded_by = (select auth.uid()));

create policy "inventory receipt attachments: admin delete"
on public.inventory_receipt_attachments for delete to authenticated
using ((select public.is_admin()));
