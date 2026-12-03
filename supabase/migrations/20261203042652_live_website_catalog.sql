-- The website reads a restricted projection of the reconciled inventory.
-- The search refresh and its public views remain independent.
begin;

alter table public.properties
  add column website_approved boolean not null default false,
  add column shared_home_id uuid,
  add column website_public_id uuid not null default gen_random_uuid() unique;
alter table public.drive_media_folders add column verified_address text;
alter table public.drive_media_files
  add column website_photo_id uuid not null default gen_random_uuid() unique,
  add column website_verified_at timestamptz,
  add column website_sort_order integer not null default 0;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('website-property-images', 'website-property-images', false, 8388608,
        array['image/jpeg','image/png','image/webp']);

-- Normalize case and whitespace while preserving unit and address punctuation.
create function app_private.website_identity_text(value text)
returns text language sql immutable strict set search_path = ''
as $$
  select nullif(nullif(lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))), ''), '-');
$$;
revoke all on function app_private.website_identity_text(text) from public, anon, authenticated;

create index inventory_source_search_id_idx on public.inventory_source_records
  (('src-' || md5(source_id || ':' || row_number::text)));

create view public.website_live_catalog with (security_invoker = true) as
with live as (
  select c.*, r.landlord_name as source_landlord,
    app_private.website_identity_text(r.source_payload->>'internal_address') as address_key,
    app_private.website_identity_text(r.unit_label) as unit_key,
    regexp_replace(upper(r.postcode), '[[:space:]]+', '', 'g') as postcode_key
  from public.search_inventory_catalog c
  join public.inventory_source_records r on c.id = 'src-' || md5(r.source_id || ':' || r.row_number::text)
  where c.is_searchable and c.state in ('immediate', 'dated')
    and regexp_replace(upper(c.postcode), '[[:space:]]+', '', 'g')
        = regexp_replace(upper(r.postcode), '[[:space:]]+', '', 'g')
    -- The reconciler can apply point updates by supplier listing ID. If such
    -- an update changes the address or unit, require a new identity review.
    and not exists (
      select 1 from public.inventory_source_records delta
      where app_private.website_identity_text(delta.landlord_name) = app_private.website_identity_text(r.landlord_name)
        and (delta.snapshot_date, delta.created_at) >= (r.snapshot_date, r.created_at)
        and app_private.website_identity_text(delta.source_payload->>'id') = app_private.website_identity_text(r.source_payload->>'id')
        and (lower(coalesce(delta.source_payload->>'official_full_list', '')) = 'false'
          or lower(coalesce(delta.source_payload->>'update_type', '')) in ('point_update','price_and_availability'))
        and lower(trim(coalesce(delta.source_payload->>'status', 'active')))
          not in ('superseded','substituido','substituído','invalid','cancelled','rejected')
        and (
          (app_private.website_identity_text(delta.source_payload->>'internal_address') is not null
            and app_private.website_identity_text(delta.source_payload->>'internal_address')
              is distinct from app_private.website_identity_text(r.source_payload->>'internal_address'))
          or (app_private.website_identity_text(delta.unit_label) is not null
            and app_private.website_identity_text(delta.unit_label)
              is distinct from app_private.website_identity_text(r.unit_label))
        )
    )
), unique_live as (
  select live.*, count(*) over (
    partition by app_private.website_identity_text(source_landlord), postcode_key, address_key, unit_key
  ) as identity_count
  from live
)
select
  p.website_public_id::text as id, case c.kind
    when 'quarto' then case c.capacity when 1 then 'Single Room' when 2 then 'Double Room' else 'Room' end
    when 'suite' then 'En-suite' when 'studio' then 'Studio'
    when 'flat' then 'Flat' when 'flat-casa' then 'Flat' when 'casa' then 'House' else 'Other'
  end as type,
  p.subtype, null::text as title,
  price.amount as price, c.price_period as price_frequency,
  coalesce((substring(c.title from ' ([1-5]) quartos?$'))::integer, p.bedrooms) as bedrooms,
  p.bathrooms, p.occupancy,
  substring(upper(trim(p.postcode)) from '^[A-Z]{1,2}[0-9][A-Z0-9]?') as postcode,
  c.postcode as search_postcode,
  case when app_private.website_identity_text(c.source_landlord) = 'viviane' then loc.region else coalesce(loc.region, c.region) end as region, p.london_zone, p.nearest_station,
  case when c.state = 'immediate' then coalesce(c.available_from, c.source_snapshot_date)
       else c.available_from end as available_from,
  p.minimum_stay, null::text as move_in_conditions, p.deposit,
  case when lower(c.bills) in ('inclusas', 'incluídas', 'incluidas', 'contas inclusas') then true
       when lower(c.bills) in ('não inclusas', 'nao inclusas', 'não incluídas', 'separadas') then false end as bills_included,
  p.furnished, p.garden, p.balcony, p.parking, p.gym, p.concierge, p.lift,
  null::text as description, p.featured, 'available'::text as status,
  p.created_at, p.updated_at,
  c.kind, c.capacity, c.adults_only, c.accepts_children,
  case when c.price_single is not null and c.price_couple > 0 then c.price_couple end as price_couple,
  (c.no_documents_required is true and c.documentation_required is not true) as no_documents,
  c.state, case when app_private.website_identity_text(c.source_landlord) = 'viviane' then loc.area else coalesce(loc.area, c.area) end as area,
  loc.station_walk, loc.market_walk, loc.bus_walk, loc.gym_walk,
  media.photos,
  case when p.shared_home_id is not null and c.kind in ('quarto', 'suite')
    then md5(jsonb_build_array(p.shared_home_id, l.id, c.postcode_key, c.address_key)::text)
  end as shared_home_key
from unique_live c
join public.landlords l on app_private.website_identity_text(l.name) = app_private.website_identity_text(c.source_landlord)
join public.properties p on p.landlord_id = l.id
  and regexp_replace(upper(p.postcode), '[[:space:]]+', '', 'g') = c.postcode_key
  and app_private.website_identity_text(p.address) = c.address_key
  and app_private.website_identity_text(p.unit_label) = c.unit_key
cross join lateral (
  select case
    when c.price_period not in ('week','month') then null
    when c.price_single is not null and c.price_couple > 0 then c.price_single
    when c.price_period = 'week' then coalesce(c.price_weekly, c.price_single)
    when c.price_period = 'month' then coalesce(c.price_monthly, c.price_single)
  end as amount
) price
left join lateral (
  select x.region, x.area, x.station_walk, x.market_walk, x.bus_walk, x.gym_walk
  from app_private.supplier_location_reference x
  where app_private.website_identity_text(x.supplier) = app_private.website_identity_text(c.source_landlord)
    and regexp_replace(upper(x.postcode), '[[:space:]]+', '', 'g') = c.postcode_key
    and app_private.website_identity_text(x.internal_address) = c.address_key
    and (app_private.website_identity_text(x.supplier) <> 'viviane' or x.source_document ilike '%.pdf%')
  order by x.source_date desc nulls last, x.updated_at desc nulls last
  limit 1
) loc on true
cross join lateral (
  select array_agg(f.website_photo_id order by f.website_sort_order, f.website_photo_id) as photos
  from public.drive_media_folders d
  join public.drive_media_files f on f.folder_id = d.folder_id
  join storage.objects o on o.bucket_id = 'website-property-images' and o.name = f.storage_path
  where d.linked_property_id = p.id and d.match_status = 'exact'
    and app_private.website_identity_text(d.landlord_name) = app_private.website_identity_text(c.source_landlord)
    and regexp_replace(upper(d.postcode), '[[:space:]]+', '', 'g') = c.postcode_key
    and app_private.website_identity_text(d.unit_label) = c.unit_key
    and app_private.website_identity_text(d.verified_address) = c.address_key
    and f.transfer_status = 'uploaded' and f.website_verified_at is not null
    and f.storage_path = 'properties/' || p.id || '/' || f.website_photo_id::text ||
      case f.mime_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' end
) media
where c.identity_count = 1 and c.address_key is not null and c.unit_key is not null
  and p.website_approved and p.status = 'available' and not p.hidden
  and p.validation_status = 'ok' and p.pending_price is null and price.amount > 0
  and (c.state <> 'dated' or c.available_from is not null)
  and cardinality(media.photos) > 0
  and not exists (
    select 1 from public.properties duplicate
    where duplicate.id <> p.id and duplicate.website_approved
      and duplicate.landlord_id = p.landlord_id
      and regexp_replace(upper(duplicate.postcode), '[[:space:]]+', '', 'g') = c.postcode_key
      and app_private.website_identity_text(duplicate.address) = c.address_key
      and app_private.website_identity_text(duplicate.unit_label) = c.unit_key
  );

create view public.website_live_photos with (security_invoker = true) as
select f.website_photo_id as id, f.storage_path, f.mime_type
from public.website_live_catalog c
cross join lateral unnest(c.photos) as approved(id)
join public.drive_media_files f on f.website_photo_id = approved.id;

revoke all on public.website_live_catalog, public.website_live_photos from public, anon, authenticated;
grant select on public.website_live_catalog, public.website_live_photos to service_role;
grant execute on function app_private.website_identity_text(text) to service_role;
grant usage on schema app_private to service_role;
grant select on app_private.supplier_location_reference to service_role;

-- Close the old anonymous catalogue at cutover. The admin still uses properties
-- and can manage its legacy gallery under the original authorized roles.
revoke select on public.properties_public from public, anon, authenticated;
drop policy if exists photos_select_public_or_admin on public.property_photos;
create policy website_legacy_photos_admin_read on public.property_photos
  for select to authenticated using (
    (select public.current_admin_role()) in ('super_admin','manager')
  );

notify pgrst, 'reload schema';
commit;
