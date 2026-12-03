\set ON_ERROR_STOP on
begin;
set local lock_timeout = '10s';
lock table public.inventory_source_records, public.lista_2_busca in share row exclusive mode;
create temporary table amr_before on commit drop as
select
  (select md5(string_agg(md5(to_jsonb(r)::text), '' order by source_id,row_number)) from public.inventory_source_records r) as source_hash,
  (select md5(string_agg(md5(to_jsonb(r)::text), '' order by id)) from public.lista_2_busca r) as lista_hash;
\ir ../supabase/catalog-functions.sql
\ir ../supabase/refresh-search-inventory.sql
\ir ../supabase/public-search.sql
\ir ../tests/reconciled-inventory.sql
do $$
begin
  assert (select source_hash from amr_before) is not distinct from
    (select md5(string_agg(md5(to_jsonb(r)::text), '' order by source_id,row_number)) from public.inventory_source_records r);
  assert (select lista_hash from amr_before) is not distinct from
    (select md5(string_agg(md5(to_jsonb(r)::text), '' order by id)) from public.lista_2_busca r);
end;
$$;
commit;
