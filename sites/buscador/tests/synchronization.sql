-- Run against a disposable clone populated with the official inventory.
begin;
do $$
declare
  baseline public.inventory_source_records%rowtype;
  sibling_id text;
  target_id text;
  point_id text;
  initial_total integer;
  lista_2_id text;
begin
  assert app_private.search_available_date('30/11', date '2026-12-02') = date '2026-11-30';
  assert app_private.search_available_date('09/01', date '2026-12-02') = date '2027-01-09';
  assert app_private.search_available_date('31/02', date '2026-12-02') is null;
  assert app_private.search_capacity('1 ou 2') = 2;
  assert app_private.search_capacity('6') = 6;
  assert app_private.search_capacity('Até 2 (padrão; confirmar)') is null;
  assert app_private.search_amount('1,250.50') = 1250.50;
  assert app_private.search_public_unit('Room A') = 'Room A';
  assert app_private.search_capacity('2 pessoas + criança (respeitar capacidade autorizada)') = 2;
  assert app_private.search_public_bills('Inclusas; Council Tax e internet à parte', 'true')
    = 'Contas parcialmente inclusas · Council Tax e internet à parte';
  assert app_private.search_public_bills('Não inclusas', 'true') = 'Não inclusas';

  select r.* into strict baseline
  from inventory_source_records r
  join search_inventory_catalog c on c.id = 'src-' || md5(r.source_id || ':' || r.row_number)
  where c.is_searchable
    and r.source_payload ? 'internal_address'
    and r.unit_label is not null
    and (select count(*) from inventory_source_records x
      where x.source_id = r.source_id and x.landlord_name = r.landlord_name
       and x.unit_label = r.unit_label
       and x.source_payload->>'internal_address' = r.source_payload->>'internal_address') = 1
    and exists (
      select from inventory_source_records s
      join search_inventory_catalog sc on sc.id = 'src-' || md5(s.source_id || ':' || s.row_number)
      where sc.is_searchable and s.landlord_name = r.landlord_name and s.source_id = r.source_id
        and r.row_number <> s.row_number
    )
  order by r.source_id, r.row_number
  limit 1;

  target_id := 'src-' || md5(baseline.source_id || ':' || baseline.row_number);
  point_id := 'sync-test-' || md5(target_id);
  select c.id into strict sibling_id
  from inventory_source_records r
  join search_inventory_catalog c on c.id = 'src-' || md5(r.source_id || ':' || r.row_number)
  where r.source_id = baseline.source_id and r.landlord_name = baseline.landlord_name
    and r.row_number <> baseline.row_number and c.is_searchable
  order by (r.source_payload->>'internal_address' = baseline.source_payload->>'internal_address') desc nulls last, c.id
  limit 1;
  select count(*) into initial_total from search_inventory_public;

  insert into inventory_source_records (source_id,row_number,snapshot_date,landlord_name,postcode,unit_label,property_type,price_text,availability_text,source_payload,created_at)
  values (point_id,baseline.row_number,baseline.snapshot_date+1,baseline.landlord_name,baseline.postcode,
    baseline.unit_label, baseline.property_type,null,null,
    baseline.source_payload || '{"official_full_list":false,"update_type":"point_update","status":"rented"}',clock_timestamp());
  assert not exists(select from search_inventory_public where id = target_id);
  assert exists(select from search_inventory_public where id = sibling_id);
  assert (select count(*) from search_inventory_public) = initial_total - 1;

  update inventory_source_records
    set source_payload = source_payload || '{"status":"pending"}'
    where source_id = point_id;
  assert not exists(select from search_inventory_public where id = target_id);
  assert exists(select from search_inventory_public where id = sibling_id);

  update inventory_source_records
    set source_payload = source_payload || '{"status":"reserved"}'
    where source_id = point_id;
  assert not exists(select from search_inventory_public where id = target_id);
  assert exists(select from search_inventory_public where id = sibling_id);

  delete from inventory_source_records where source_id = point_id;
  assert (select count(*) from search_inventory_public) = initial_total;

  -- Replay two independent updates using data from the same official row.
  insert into inventory_source_records (source_id,row_number,snapshot_date,landlord_name,postcode,unit_label,property_type,price_text,availability_text,source_payload,created_at)
  values
    (point_id,baseline.row_number,baseline.snapshot_date+1,baseline.landlord_name,baseline.postcode,
      baseline.unit_label,baseline.property_type,null,null,
      jsonb_build_object('internal_address',baseline.source_payload->>'internal_address',
        'official_full_list',false,'status','active','price_monthly',1200,'price_frequency','month'),clock_timestamp()),
    (point_id || '-date',baseline.row_number,baseline.snapshot_date+2,baseline.landlord_name,baseline.postcode,
      baseline.unit_label,baseline.property_type,null,to_char(baseline.snapshot_date+3,'YYYY-MM-DD'),
      jsonb_build_object('internal_address',baseline.source_payload->>'internal_address',
        'official_full_list',false,'status','active'),clock_timestamp());
  assert exists(select from search_inventory_public where id = target_id
    and price_monthly = 1200 and price_period = 'month' and available_from = baseline.snapshot_date+3);
  assert exists(select from search_inventory_public where id = sibling_id);

  -- Once a newer official full list arrives, it defines that supplier's inventory.
  insert into inventory_source_records (source_id,row_number,snapshot_date,landlord_name,postcode,unit_label,property_type,price_text,availability_text,source_payload,created_at)
  values (point_id || '-full',baseline.row_number,baseline.snapshot_date+3,baseline.landlord_name,baseline.postcode,
    baseline.unit_label,baseline.property_type,baseline.price_text,baseline.availability_text,
    baseline.source_payload || '{"official_full_list":true,"status":"active"}',clock_timestamp());
  assert not exists(select from search_inventory_public where id in (target_id,sibling_id));
  assert exists(select from search_inventory_public where id = 'src-' || md5(point_id || '-full:' || baseline.row_number));
  delete from inventory_source_records where source_id in (point_id,point_id || '-date',point_id || '-full');
  assert (select count(*) from search_inventory_public) = initial_total;

  insert into app_private.search_supplier_controls values (lower(btrim(baseline.landlord_name)),false);
  assert not exists(select from search_inventory_public where id in (target_id,sibling_id));
  delete from app_private.search_supplier_controls where supplier_key = lower(btrim(baseline.landlord_name));
  assert (select count(*) from search_inventory_public) = initial_total;

  assert not exists (select from search_inventory_public where id like 'l2-%' and not documentation_required);
  assert exists (select from search_inventory_public where id like 'l2-%' and state = 'listed');
  select id into strict lista_2_id from lista_2_busca where disponivel_buscador and duplicidade_a_conferir is false order by id limit 1;
  update lista_2_busca set disponibilidade_label = 'Disponibilidade confirmada' where id = lista_2_id;
  assert exists(select from search_inventory_public where id = 'l2-' || md5(lista_2_id)
    and state = 'confirmed' and documentation_required);
  update lista_2_busca set duplicidade_a_conferir = true where id = lista_2_id;
  assert not exists(select from search_inventory_public where id = 'l2-' || md5(lista_2_id));
  update lista_2_busca set duplicidade_a_conferir = false, disponibilidade_label = 'Reservado' where id = lista_2_id;
  assert not exists(select from search_inventory_public where id = 'l2-' || md5(lista_2_id));
  assert (select count(*) = count(distinct id) from search_inventory_public);
  assert not has_table_privilege('anon','inventory_source_records','select');
  assert not has_table_privilege('anon','lista_2_busca','select');
  assert has_table_privilege('anon','search_inventory_public','select');
end;
$$;
set local role anon;
select jsonb_array_length(public.read_search_inventory());
rollback;
