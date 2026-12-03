-- Acceptance criteria for the reconciled inventory preceding rollout.
do $$
declare
  actual jsonb;
  expected constant jsonb := '{
    "anderson":5,"carlos":11,"claudio/philip":6,"cleiton":2,"fred":11,"gleydson":10,
    "joão/nati":6,"klemerson":16,"leandro":43,"naiara":12,"suzana/ronin":8,"viviane":77
  }';
begin
  select jsonb_object_agg(supplier, total) into actual from (
    select regexp_replace(lower(r.landlord_name), '\s+', '', 'g') supplier, count(*) total
    from public.inventory_source_records r
    join public.search_inventory_public c on c.id = 'src-' || md5(r.source_id || ':' || r.row_number)
    group by 1
  ) counts;
  assert actual is not distinct from expected, 'Contagem de acomodações por fornecedor divergente';
  assert (select count(*) from public.search_inventory_public where id like 'src-%') = 207;
  assert (select count(*) from public.lista_2_busca) = 93;
  assert (select count(*) from public.lista_2_busca where duplicidade_a_conferir) = 25;
  assert (select count(*) from public.search_inventory_public where id like 'l2-%') = 68;
  assert (select jsonb_array_length(public.read_search_inventory())) = 275;
  assert not exists (
    select 1 from public.lista_2_busca l
    join public.search_inventory_public p on p.id = 'l2-' || md5(l.id)
    where l.duplicidade_a_conferir is distinct from false
  ), 'Possível duplicidade da Lista 2 exposta';
  assert not exists (
    select 1 from public.search_inventory_public
    where id like 'l2-%' and (state <> 'listed' or documentation_required is distinct from true)
  );
  assert not exists (select 1 from public.search_inventory_public where postcode = 'SW16 2TG');
  assert exists (select 1 from public.search_inventory_public
    where postcode = 'SW2 4EB' and price_weekly = 280 and price_period = 'week');
  assert exists (select 1 from public.search_inventory_public
    where postcode = 'SW6 3BZ' and available_from = date '2026-12-15');
  assert exists (select 1 from public.search_inventory_public
    where postcode = 'CR7 6HT' and price_weekly = 380 and price_period = 'week' and available_from = date '2026-12-12');
  assert exists (select 1 from public.search_inventory_public
    where postcode = 'CR0 6EA' and price_weekly = 660 and price_period = 'week');
  assert exists (select 1 from public.search_inventory_public
    where postcode = 'SE5 9PU' and price_weekly = 450 and price_period = 'week' and available_from = date '2026-12-19');
end;
$$;
