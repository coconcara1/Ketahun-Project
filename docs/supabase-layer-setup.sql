-- Bulk-enable public read access and GeoJSON views for approved OSM layers.
-- Run this in the Supabase SQL Editor.

do $$
declare
  tbl text;
  geom_col text;
  tables text[] := array[
    'jawa_osm_natural_a_free_1',
    'jawa_osm_natural_free_1',
    'jawa_osm_water_a_free_1',
    'jawa_osm_waterways_free_1',
    'kalimantan_osm_landuse_a_free_1',
    'kalimantan_osm_natural_a_free_1',
    'kalimantan_osm_natural_free_1',
    'kalimantan_osm_water_a_free_1',
    'kalimantan_osm_waterways_free_1',
    'maluku_osm_landuse_a_free_1',
    'maluku_osm_natural_a_free_1',
    'maluku_osm_natural_free_1',
    'maluku_osm_water_a_free_1',
    'maluku_osm_waterways_free_1',
    'nuteng_osm_natural_a_free_1',
    'nuteng_osm_natural_free_1',
    'nuteng_osm_water_a_free_1',
    'papua_osm_landuse_a_free_1',
    'papua_osm_natural_a_free_1',
    'papua_osm_natural_free_1',
    'papua_osm_water_a_free_1',
    'papua_osm_waterways_free_1',
    'sulawesi_osm_landuse_a_free_1',
    'sulawesi_osm_natural_a_free_1',
    'sulawesi_osm_natural_free_1',
    'sulawesi_osm_waterways_free_1',
    'sumatera_osm_landuse_a_free_1',
    'sumatera_osm_natural_a_free_1',
    'sumatera_osm_natural_free_1',
    'sumatera_osm_water_a_free_1',
    'sumatera_osm_waterways_free_1'
  ];
begin
  execute 'grant usage on schema public to anon, authenticated';

  foreach tbl in array tables loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('grant select on table public.%I to anon, authenticated', tbl);

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = tbl
        and policyname = 'Public read'
    ) then
      execute format(
        'create policy "Public read" on public.%I for select to anon, authenticated using (true)',
        tbl
      );
    end if;

    select c.column_name
      into geom_col
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = tbl
      and (
        c.udt_name in ('geometry', 'geography')
        or c.column_name in ('geom', 'geometry', 'wkb_geometry')
      )
    order by case
      when c.column_name = 'geom' then 1
      when c.column_name = 'geometry' then 2
      when c.column_name = 'wkb_geometry' then 3
      else 4
    end
    limit 1;

    if geom_col is null then
      raise exception 'No geometry column found for table public.%', tbl;
    end if;

    execute format(
      'create or replace view public.%I as
       select jsonb_build_object(
         ''type'', ''Feature'',
         ''geometry'', st_asgeojson(t.%I)::jsonb,
         ''properties'', to_jsonb(t) - %L
       ) as feature
       from public.%I t
       where t.%I is not null',
      tbl || '_geojson',
      geom_col,
      geom_col,
      tbl,
      geom_col
    );

    execute format('grant select on table public.%I to anon, authenticated', tbl || '_geojson');
  end loop;
end $$;
