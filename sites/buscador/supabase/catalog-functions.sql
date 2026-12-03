create table if not exists app_private.search_supplier_controls (
  supplier_key text primary key check (supplier_key = lower(btrim(supplier_key)) and supplier_key <> ''),
  active boolean not null
);
alter table app_private.search_supplier_controls enable row level security;
revoke all on app_private.search_supplier_controls from public, anon, authenticated;

create or replace function app_private.search_available_date(raw_date text, snapshot date)
returns date language plpgsql immutable strict set search_path = pg_catalog as $$
declare
  parts text[];
  result date;
  source_year integer := extract(year from snapshot);
  day_number integer;
  month_number integer;
begin
  if btrim(raw_date) ~ '^\d{4}-\d{2}-\d{2}$' then return btrim(raw_date)::date; end if;
  parts := regexp_match(btrim(raw_date), '^(\d{1,2})/(\d{1,2})(?:/(\d{4}))?$');
  if parts is null then return null; end if;
  day_number := parts[1]::integer;
  month_number := parts[2]::integer;
  if parts[3] is not null then return make_date(parts[3]::integer, month_number, day_number); end if;
  if month_number - extract(month from snapshot) > 6 then source_year := source_year - 1; end if;
  if extract(month from snapshot) - month_number > 6 then source_year := source_year + 1; end if;
  return make_date(source_year, month_number, day_number);
exception when datetime_field_overflow or invalid_datetime_format then
  return null;
end;
$$;

create or replace function app_private.search_capacity(people text)
returns integer language sql immutable strict set search_path = pg_catalog as $$
  select case
    when people ~* 'confirm|consult' then null
    else (regexp_match(btrim(people),
      '^(?:(?:até|up to)\s+)?(?:[1-9][0-9]?\s*(?:ou|or|a|[-–])\s*)?([1-9][0-9]?)(?:$|\s)'))[1]::integer
  end;
$$;

create or replace function app_private.search_amount(amount text)
returns numeric language sql immutable strict set search_path = pg_catalog as $$
  select case when btrim(amount) ~ '^(?:[0-9]{1,9}|[0-9]{1,3}(?:,[0-9]{3}){1,2})(?:\.[0-9]{1,2})?$'
    then replace(btrim(amount), ',', '')::numeric end;
$$;

create or replace function app_private.search_public_unit(unit text)
returns text language sql immutable strict set search_path = pg_catalog as $$
  select case when btrim(unit) ~* '^(?:quarto|room|suíte|suite|unidade|unit|studio)\s+[a-z0-9]{1,4}$'
    or btrim(unit) ~* '^[a-z]$' then btrim(unit) end;
$$;

revoke execute on function app_private.search_available_date(text,date),
  app_private.search_capacity(text), app_private.search_amount(text), app_private.search_public_unit(text)
  from public, anon, authenticated;

create or replace function app_private.search_public_bills(bill_status text, included text)
returns text language sql immutable set search_path = pg_catalog as $$
  select case
    when bill_status ~* 'council tax.*internet|internet.*council tax'
      then 'Contas parcialmente inclusas · Council Tax e internet à parte'
    when bill_status ~* 'eletricidade.*council tax|council tax.*eletricidade'
      then 'Contas parcialmente inclusas · eletricidade e Council Tax à parte'
    when bill_status ~* 'council tax'
      then 'Contas parcialmente inclusas · Council Tax à parte'
    when bill_status ~* '^(não|nao) inclus' then 'Não inclusas'
    when bill_status ~* 'à parte|exceto|parcial|separad' then 'Contas parcialmente inclusas · exceções a confirmar'
    when bill_status ~* '^inclus' then 'Inclusas'
    when nullif(btrim(bill_status),'') is null and lower(included) = 'true' then 'Inclusas'
    when nullif(btrim(bill_status),'') is null and lower(included) = 'false' then 'Não inclusas'
    else 'A confirmar'
  end;
$$;
revoke execute on function app_private.search_public_bills(text,text) from public, anon, authenticated;
