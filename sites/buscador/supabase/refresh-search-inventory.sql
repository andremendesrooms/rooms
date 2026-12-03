CREATE OR REPLACE FUNCTION app_private.refresh_search_inventory_catalog()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
begin
  perform pg_advisory_xact_lock(719418, 1);
  delete from public.search_inventory_catalog;
  insert into public.search_inventory_catalog (
    id, kind, title, unit, postcode, area, region, capacity, adults_only, occupancy_label,
    price_single, price_couple, price_weekly, price_monthly, price_text, price_period, bills,
    state, available_from, no_documents_required, documentation_required, accepts_children,
    source_snapshot_date, is_searchable
  )
  with recursive input as materialized (
    select r.*,
      lower(btrim(r.landlord_name)) as supplier,
      lower(btrim(coalesce(r.source_payload->>'status','active'))) as status,
      nullif(lower(btrim(r.source_payload->>'id')), '') as listing_key,
      nullif(regexp_replace(lower(btrim(coalesce(r.source_payload->>'internal_address',
        r.source_payload->>'street', ''))), '[^a-z0-9]', '', 'g'), '') as address_key,
      nullif(regexp_replace(upper(coalesce(r.postcode,'')), '[^A-Z0-9]', '', 'g'), '') as postcode_key,
      nullif(nullif(lower(btrim(coalesce(r.unit_label, r.source_payload->>'unit',''))), ''), '-') as unit_key,
      (lower(coalesce(r.source_payload->>'official_full_list','')) = 'false'
        or lower(coalesce(r.source_payload->>'update_type','')) in ('point_update','price_and_availability')) as is_point
    from public.inventory_source_records r
    where not exists (
      select 1 from app_private.search_supplier_controls c
      where c.supplier_key = lower(btrim(r.landlord_name)) and not c.active
    )
  ), batches as (
    select supplier, source_id, snapshot_date, max(created_at) as received_at
    from input
    where not is_point
    group by supplier, source_id, snapshot_date
    having bool_or(status not in ('pending','pendente','invalid','cancelled','rejected'))
  ), baselines as (
    select distinct on (supplier) *
    from batches
    order by supplier, snapshot_date desc, received_at desc, source_id desc
  ), baseline_rows as materialized (
    select r.*, b.received_at as baseline_received_at
    from input r join baselines b using (supplier, source_id, snapshot_date)
    where not r.is_point
  ), candidate_points as materialized (
    select p.*, b.source_id as base_source_id, b.row_number as base_row_number,
      count(*) over (partition by p.supplier, p.source_id, p.row_number) as match_count
    from input p join baseline_rows b on p.supplier = b.supplier
      and (p.snapshot_date, p.created_at) >= (b.snapshot_date, b.baseline_received_at)
      and (p.listing_key is not null and p.listing_key = b.listing_key or (
        (p.listing_key is null or b.listing_key is null)
        and p.unit_key is not distinct from b.unit_key
        and (
          p.address_key is not null and p.address_key = b.address_key
          or (p.address_key is null or b.address_key is null) and p.postcode_key = b.postcode_key
            and (p.unit_key is not null or p.address_key is null and b.address_key is null)
        )
      ))
    where p.is_point and p.status not in ('superseded','substituido','substituído','invalid','cancelled','rejected')
  ), points as (
    select p.*, row_number() over (
      partition by supplier,base_source_id,base_row_number
      order by snapshot_date,created_at,source_id,row_number
    ) as sequence
    from candidate_points p
    where match_count = 1
  ), versions as (
    select b.supplier,b.source_id,b.row_number,b.snapshot_date,b.postcode,b.unit_label,
      b.property_type,b.price_text,b.availability_text,b.source_payload,0::bigint as sequence
    from baseline_rows b
    union all
    select b.supplier,b.source_id,b.row_number,p.snapshot_date,
      coalesce(nullif(p.postcode,''),b.postcode),
      coalesce(nullif(p.unit_label,''),b.unit_label),
      coalesce(nullif(p.property_type,''),b.property_type),
      case when flags.updates_price then p.price_text else b.price_text end,
      case when flags.updates_availability then p.availability_text else b.availability_text end,
      (case when flags.updates_price
        then b.source_payload - array['price_single','price_couple','price_weekly','price_monthly','price_weekly_equivalent','price_frequency']
        else b.source_payload end
      ) - (case when flags.updates_availability then array['available_from','date'] else array[]::text[] end)
        || jsonb_strip_nulls(p.source_payload),
      p.sequence
    from versions b join points p on p.supplier = b.supplier and p.base_source_id = b.source_id
      and p.base_row_number = b.row_number and p.sequence = b.sequence + 1
    cross join lateral (
      select coalesce(nullif(p.price_text,''),p.source_payload->>'price_single',p.source_payload->>'price_weekly',p.source_payload->>'price_monthly') is not null as updates_price,
        coalesce(nullif(p.availability_text,''),p.source_payload->>'available_from',p.source_payload->>'date') is not null as updates_availability
    ) flags
  ), effective as (
    select distinct on (supplier,source_id,row_number) *
    from versions
    order by supplier,source_id,row_number,sequence desc
  ), source_rows as (
    select r.*,
      lower(concat_ws(' ',nullif(r.availability_text,''),r.source_payload->>'date')) as availability_value,
      case when btrim(r.source_payload->>'date') ~ '^\d{1,2}/\d{1,2}$'
        then r.source_payload->>'date'
        when btrim(r.availability_text) ~ '^\d{1,2}/\d{1,2}$'
        then r.availability_text
        else coalesce(nullif(r.source_payload->>'available_from',''),
          nullif(r.source_payload->>'date',''), nullif(r.availability_text,'')) end as date_value,
      lower(btrim(coalesce(r.source_payload->>'status','active'))) as source_status
    from effective r
  ),
  normalized as (
    select
      r.*,
      case
        when lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%studio%' then 'studio'
        when lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%suíte%' or lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%suite%' then 'suite'
        when lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%casa%' then 'casa'
        when lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%flat%' then 'flat'
        when lower(coalesce(r.property_type, r.source_payload->>'cat', '')) like '%quarto%' or lower(coalesce(r.property_type, r.source_payload->>'cat', '')) in ('single','double','ensuite') then 'quarto'
        else 'outro'
      end as normalized_kind,
      regexp_replace(coalesce(nullif(r.property_type, ''), nullif(r.source_payload->>'cat',''), 'Imóvel'), '[(]s[)]', '', 'gi') as normalized_title,
      case upper(coalesce(r.source_payload->>'region',''))
        when 'SUL' then 'Sul' when 'NORTE' then 'Norte' when 'NOROESTE' then 'Noroeste'
        when 'LESTE' then 'Leste' when 'OESTE' then 'Oeste' when 'CENTRO' then 'Centro'
        when 'SUDOESTE' then 'Sudoeste' else nullif(r.source_payload->>'region','')
      end as normalized_region,
      app_private.search_capacity(r.source_payload->>'people') as normalized_capacity,
      case when lower(r.availability_value) like '%imediat%' then r.snapshot_date
        else app_private.search_available_date(r.date_value,r.snapshot_date) end as normalized_available_from,
      case
        when lower(coalesce(r.price_text,'')) ~ '/[[:space:]]*(mês|mes|month)|pcm|por mês' then 'month'
        when lower(coalesce(r.price_text,'')) ~ '/[[:space:]]*(sem|week)|pw\y|por semana' then 'week'
        when app_private.search_amount(r.source_payload->>'price_monthly') is not null
          and (app_private.search_amount(r.source_payload->>'price_weekly') is null
            or app_private.search_amount(r.source_payload->>'price_weekly')
              = app_private.search_amount(r.source_payload->>'price_weekly_equivalent')) then 'month'
        when lower(r.source_payload->>'price_frequency') in ('week','month') then lower(r.source_payload->>'price_frequency')
        when app_private.search_amount(r.source_payload->>'price_monthly') is not null then 'month'
        when app_private.search_amount(r.source_payload->>'price_weekly') is not null then 'week'
        else 'unknown'
      end as normalized_period
    from source_rows r
  )
  select
    'src-' || md5(r.source_id || ':' || r.row_number::text),
    r.normalized_kind,
    r.normalized_title,
    app_private.search_public_unit(r.unit_label),
    upper(r.postcode),
    nullif(r.source_payload->>'area',''),
    r.normalized_region,
    r.normalized_capacity,
    case
      when lower(r.source_payload->>'accepts_children') = 'true' then false
      when lower(r.source_payload->>'accepts_children') = 'false'
        or lower(coalesce(r.source_payload->>'people','')) ~ 'adult' then true
    end,
    case
      when r.normalized_capacity is not null
        and lower(r.source_payload->>'accepts_children') = 'true'
        and lower(r.source_payload->>'people') ~ '\+\s*criança'
      then r.normalized_capacity || ' pessoas + criança (sujeito à capacidade autorizada)'
    end,
    app_private.search_amount(r.source_payload->>'price_single'),
    app_private.search_amount(r.source_payload->>'price_couple'),
    coalesce(app_private.search_amount(r.source_payload->>'price_weekly'),
      case when r.normalized_period = 'week' then
        coalesce(app_private.search_amount(r.source_payload->>'price_couple'),
          app_private.search_amount(r.source_payload->>'price_single'),
          app_private.search_amount(substring(r.price_text from '^\s*£?\s*([0-9,.]+)\s*(?:/|$)'))) end),
    coalesce(app_private.search_amount(r.source_payload->>'price_monthly'),
      case when r.normalized_period = 'month' then
        coalesce(app_private.search_amount(r.source_payload->>'price_couple'),
          app_private.search_amount(r.source_payload->>'price_single'),
          app_private.search_amount(substring(r.price_text from '^\s*£?\s*([0-9,.]+)\s*(?:/|$)'))) end),
    case when r.price_text ~* '^[£0-9,. /()–-]+(semana|mês|mes|week|month|pcm|pw)?[[:space:]]*$' then r.price_text end,
    r.normalized_period,
    app_private.search_public_bills(r.source_payload->>'bill_status', r.source_payload->>'bills_included'),
    case
      when r.source_status in ('active','available') and (
        lower(r.availability_value) like '%imediat%' or r.normalized_available_from is not null
      ) then case when lower(r.availability_value) like '%imediat%' then 'immediate' else 'dated' end
      else 'blocked'
    end,
    r.normalized_available_from,
    (lower(coalesce(r.source_payload->>'doc','')) like '%sem burocracia%' or lower(coalesce(r.source_payload->>'doc','')) like '%sem documento%'),
    coalesce(lower(r.source_payload->>'documentation_required') = 'true',false) or coalesce(lower(r.source_payload->>'docs_required') = 'true',false),
    case lower(r.source_payload->>'accepts_children') when 'true' then true when 'false' then false end,
    r.snapshot_date,
    (
      r.source_status in ('active','available')
      and r.availability_value !~ 'confirm|pending|penden|booked|let agreed|superseded|indispon|unavail'
      and lower(r.availability_value) not like '%reserv%'
      and lower(r.availability_value) not like '%alugad%'
      and lower(r.availability_value) not like '%rented%'
      and lower(r.availability_value) not like '%substitu%'
      and lower(r.availability_value) not like '%replac%'
      and (lower(r.availability_value) like '%imediat%' or r.normalized_available_from is not null)
      and coalesce(nullif(r.postcode,''),'') <> ''
    )
  from normalized r
  where coalesce(nullif(r.postcode,''),'') <> '';
end;
$function$
