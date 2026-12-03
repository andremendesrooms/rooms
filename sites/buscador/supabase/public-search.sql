-- The old catalogue endpoint stays available to the currently published build.
-- The new endpoint projects only fields the search renders or filters.
create or replace view public.search_inventory_public with (security_barrier = true) as
select id, kind, title, unit, postcode, area, region, capacity, adults_only, occupancy_label,
  price_single, price_couple, price_weekly, price_monthly, price_period, bills, state, available_from,
  no_documents_required, documentation_required, accepts_children, source_snapshot_date, false as possible_duplicate
from public.search_inventory_catalog
where is_searchable and state in ('immediate','dated')
union all
select 'l2-' || md5(id),
  case
    when tipo ~* 'studio' then 'studio'
    when tipo ~* 'suíte|suite|ensuite' then 'suite'
    when tipo ~* 'casa' then 'casa'
    when tipo ~* 'flat' then 'flat'
    when tipo ~* 'quarto|single|double|room' then 'quarto'
    else 'outro'
  end,
  regexp_replace(tipo, '\(s\)', '', 'gi'),
  case when btrim(unidade) ~* '^(?:(?:quarto|room|suíte|suite|unidade|unit|studio)\s+[a-z0-9]{1,4}|[a-z])$'
    then btrim(unidade) end,
  upper(btrim(postcode)), nullif(regiao,''), null::text,
  case when tipo ~* '\ysingle\y' then 1 end, null::boolean, null::text,
  preco_gbp, null::numeric,
  case when periodicidade = 'week' then preco_gbp end,
  case when periodicidade = 'month' then preco_gbp end,
  case when periodicidade in ('week','month') then periodicidade else 'unknown' end,
  'A confirmar',
  case when lower(btrim(disponibilidade_label)) in ('confirmada','disponibilidade confirmada','disponível confirmado')
    then 'confirmed' else 'listed' end,
  null::date, false, true, null::boolean, data_lista, coalesce(duplicidade_a_conferir,false)
from public.lista_2_busca
where disponivel_buscador
  and nullif(btrim(postcode),'') is not null
  and lower(btrim(disponibilidade_label)) in (
    'a confirmar','disponibilidade a confirmar','confirmada','disponibilidade confirmada','disponível confirmado'
  );

create or replace function public.read_search_inventory()
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.id), '[]'::jsonb)
  from public.search_inventory_public item;
$$;
revoke all on function public.read_search_inventory() from public, anon, authenticated;
grant execute on function public.read_search_inventory() to anon, authenticated;

revoke all on public.search_inventory_public from public, anon, authenticated;
grant select on public.search_inventory_public to anon, authenticated;
revoke select on public.lista_2_busca, public.search_lista_2_public from anon, authenticated;
revoke execute on function app_private.refresh_search_inventory_catalog() from public, anon, authenticated;
drop policy if exists search_inventory_catalog_public_read on public.search_inventory_catalog;
create policy search_inventory_catalog_public_read on public.search_inventory_catalog
  for select to anon, authenticated using (is_searchable and state in ('immediate','dated'));

drop trigger if exists search_supplier_controls_refresh on app_private.search_supplier_controls;
create trigger search_supplier_controls_refresh after insert or update or delete
  on app_private.search_supplier_controls for each statement
  execute function app_private.on_inventory_source_records_refresh_search_catalog();

select app_private.refresh_search_inventory_catalog();
