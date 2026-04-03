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
    'sumatera_osm_waterways_free_1',
    '20260131-area-terdampak',
    'batas_das_klhk'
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


-- Bounded loader for the main watershed layer. Run this after the block above.
create or replace function public.get_batas_das_klhk_geojson(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  simplify_tolerance_m double precision default 1500,
  feature_limit integer default 600
)
returns table(feature jsonb)
language plpgsql
security invoker
set search_path = public
as $$
declare
  geom_col text;
begin
  select c.column_name
    into geom_col
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'batas_das_klhk'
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
    raise exception 'No geometry column found for public.batas_das_klhk';
  end if;

  return query execute format(
    $sql$
      with bounded as (
        select t.*
        from public.batas_das_klhk t
        where t.%1$I is not null
          and st_intersects(
            t.%1$I,
            st_makeenvelope($1, $2, $3, $4, 4326)
          )
        limit $6
      )
      select jsonb_build_object(
        'type', 'Feature',
        'geometry',
          st_asgeojson(
            case
              when $5 > 0 then st_transform(
                st_simplifypreservetopology(st_transform(b.%1$I, 3857), $5),
                4326
              )
              else b.%1$I
            end,
            6
          )::jsonb,
        'properties', to_jsonb(b) - %2$L
      ) as feature
      from bounded b
    $sql$,
    geom_col,
    geom_col
  )
  using min_lng, min_lat, max_lng, max_lat, greatest(coalesce(simplify_tolerance_m, 0), 0), greatest(coalesce(feature_limit, 600), 1);
end;
$$;

grant execute on function public.get_batas_das_klhk_geojson(double precision, double precision, double precision, double precision, double precision, integer) to anon, authenticated;

-- Catchment search and selection helpers for batas_das_klhk.
create or replace function public.search_batas_das_klhk(
  search_text text,
  feature_limit integer default 8
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  nama_col text;
  wil_col text;
begin
  select column_name into nama_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'nama_das'
  limit 1;

  select column_name into wil_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'wil_kerja'
  limit 1;

  return query execute format(
    $sql$
      select
        jsonb_build_object(
          'type', 'Feature',
          'geometry', extensions.st_asgeojson(extensions.st_transform(t.geom, 4326), 6)::jsonb,
          'properties', to_jsonb(t) - 'geom'
        ) as feature,
        coalesce(t.%1$I::text, 'Unnamed DAS') as nama_das,
        coalesce(t.%2$I::text, '-') as wil_kerja
      from public.batas_das_klhk t
      where t.geom is not null
        and (
          lower(coalesce(t.%1$I::text, '')) like lower($1)
          or lower(coalesce(t.%2$I::text, '')) like lower($1)
        )
      order by coalesce(t.%1$I::text, '')
      limit $2
    $sql$,
    coalesce(nama_col, 'nama_das'),
    coalesce(wil_col, 'wil_kerja')
  )
  using '%' || search_text || '%', greatest(coalesce(feature_limit, 8), 1);
end;
$$;

grant execute on function public.search_batas_das_klhk(text, integer) to anon, authenticated;

create or replace function public.find_batas_das_klhk_by_point(
  input_lng double precision,
  input_lat double precision,
  feature_limit integer default 10
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  nama_col text;
  wil_col text;
begin
  select column_name into nama_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'nama_das'
  limit 1;

  select column_name into wil_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'wil_kerja'
  limit 1;

  return query execute format(
    $sql$
      select
        jsonb_build_object(
          'type', 'Feature',
          'geometry', extensions.st_asgeojson(extensions.st_transform(t.geom, 4326), 6)::jsonb,
          'properties', to_jsonb(t) - 'geom'
        ) as feature,
        coalesce(t.%1$I::text, 'Unnamed DAS') as nama_das,
        coalesce(t.%2$I::text, '-') as wil_kerja
      from public.batas_das_klhk t
      where t.geom is not null
        and extensions.st_intersects(
          t.geom,
          extensions.st_transform(extensions.st_setsrid(extensions.st_makepoint($1, $2), 4326), 3857)
        )
      limit $3
    $sql$,
    coalesce(nama_col, 'nama_das'),
    coalesce(wil_col, 'wil_kerja')
  )
  using input_lng, input_lat, greatest(coalesce(feature_limit, 10), 1);
end;
$$;

grant execute on function public.find_batas_das_klhk_by_point(double precision, double precision, integer) to anon, authenticated;

create or replace function public.find_batas_das_klhk_by_geometry(
  selection_geometry jsonb,
  feature_limit integer default 10
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  nama_col text;
  wil_col text;
begin
  select column_name into nama_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'nama_das'
  limit 1;

  select column_name into wil_col
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'batas_das_klhk'
    and lower(column_name) = 'wil_kerja'
  limit 1;

  return query execute format(
    $sql$
      with selection as (
        select extensions.st_transform(
          extensions.st_setsrid(extensions.st_geomfromgeojson($1::text), 4326),
          3857
        ) as geom
      )
      select
        jsonb_build_object(
          'type', 'Feature',
          'geometry', extensions.st_asgeojson(extensions.st_transform(t.geom, 4326), 6)::jsonb,
          'properties', to_jsonb(t) - 'geom'
        ) as feature,
        coalesce(t.%1$I::text, 'Unnamed DAS') as nama_das,
        coalesce(t.%2$I::text, '-') as wil_kerja
      from public.batas_das_klhk t
      cross join selection s
      where t.geom is not null
        and extensions.st_intersects(t.geom, s.geom)
      order by extensions.st_area(extensions.st_intersection(t.geom, s.geom)) desc
      limit $2
    $sql$,
    coalesce(nama_col, 'nama_das'),
    coalesce(wil_col, 'wil_kerja')
  )
  using selection_geometry, greatest(coalesce(feature_limit, 10), 1);
end;
$$;

grant execute on function public.find_batas_das_klhk_by_geometry(jsonb, integer) to anon, authenticated;

create or replace function public.get_hydrology_for_catchment(
  catchment_geometry jsonb,
  simplify_tolerance_m double precision default 25,
  per_table_limit integer default 1200
)
returns table(layer_name text, source_table text, feature jsonb)
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  table_name text;
  geom_col text;
  geom_srid integer;
  water_tables text[] := array[
    'jawa_osm_water_a_free_1',
    'kalimantan_osm_water_a_free_1',
    'maluku_osm_water_a_free_1',
    'nuteng_osm_water_a_free_1',
    'papua_osm_water_a_free_1',
    'sumatera_osm_water_a_free_1'
  ];
  waterways_tables text[] := array[
    'jawa_osm_waterways_free_1',
    'kalimantan_osm_waterways_free_1',
    'maluku_osm_waterways_free_1',
    'papua_osm_waterways_free_1',
    'sulawesi_osm_waterways_free_1',
    'sumatera_osm_waterways_free_1'
  ];
begin
  foreach table_name in array water_tables loop
    select c.column_name
      into geom_col
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = table_name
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
      continue;
    end if;

    execute format('select coalesce(nullif(extensions.st_srid(%I), 0), 4326) from public.%I where %I is not null limit 1', geom_col, table_name, geom_col)
      into geom_srid;
    geom_srid := coalesce(geom_srid, 4326);

    return query execute format(
      $sql$
        with selection as (
          select extensions.st_transform(
            extensions.st_setsrid(extensions.st_geomfromgeojson($1::text), 4326),
            $2
          ) as geom
        )
        select
          'water'::text as layer_name,
          %3$L as source_table,
          jsonb_build_object(
            'type', 'Feature',
            'geometry', extensions.st_asgeojson(
              extensions.st_transform(
                case
                  when $4 > 0 then extensions.st_transform(
                    extensions.st_simplifypreservetopology(extensions.st_transform(t.%1$I, 3857), $4),
                    $2
                  )
                  else t.%1$I
                end,
                4326
              ),
              6
            )::jsonb,
            'properties', to_jsonb(t) - %4$L
          ) as feature
        from public.%2$I t
        cross join selection s
        where t.%1$I is not null
          and extensions.st_intersects(t.%1$I, s.geom)
        limit $5
      $sql$,
      geom_col,
      table_name,
      table_name,
      geom_col
    ) using catchment_geometry, geom_srid, table_name, greatest(coalesce(simplify_tolerance_m, 0), 0), greatest(coalesce(per_table_limit, 1200), 1);
  end loop;

  foreach table_name in array waterways_tables loop
    select c.column_name
      into geom_col
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = table_name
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
      continue;
    end if;

    execute format('select coalesce(nullif(extensions.st_srid(%I), 0), 4326) from public.%I where %I is not null limit 1', geom_col, table_name, geom_col)
      into geom_srid;
    geom_srid := coalesce(geom_srid, 4326);

    return query execute format(
      $sql$
        with selection as (
          select extensions.st_transform(
            extensions.st_setsrid(extensions.st_geomfromgeojson($1::text), 4326),
            $2
          ) as geom
        )
        select
          'waterways'::text as layer_name,
          %3$L as source_table,
          jsonb_build_object(
            'type', 'Feature',
            'geometry', extensions.st_asgeojson(
              extensions.st_transform(
                case
                  when $4 > 0 then extensions.st_transform(
                    extensions.st_simplifypreservetopology(extensions.st_transform(t.%1$I, 3857), $4),
                    $2
                  )
                  else t.%1$I
                end,
                4326
              ),
              6
            )::jsonb,
            'properties', to_jsonb(t) - %4$L
          ) as feature
        from public.%2$I t
        cross join selection s
        where t.%1$I is not null
          and extensions.st_intersects(t.%1$I, s.geom)
        limit $5
      $sql$,
      geom_col,
      table_name,
      table_name,
      geom_col
    ) using catchment_geometry, geom_srid, table_name, greatest(coalesce(simplify_tolerance_m, 0), 0), greatest(coalesce(per_table_limit, 1200), 1);
  end loop;
end;
$$;

grant execute on function public.get_hydrology_for_catchment(jsonb, double precision, integer) to anon, authenticated;

-- Compatibility wrappers for Supabase schema cache argument ordering.
create or replace function public.search_batas_das_klhk(
  feature_limit integer,
  search_text text
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language sql
security invoker
set search_path = public, extensions
as $$
  select * from public.search_batas_das_klhk(search_text, feature_limit);
$$;

grant execute on function public.search_batas_das_klhk(integer, text) to anon, authenticated;

create or replace function public.find_batas_das_klhk_by_point(
  feature_limit integer,
  input_lat double precision,
  input_lng double precision
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language sql
security invoker
set search_path = public, extensions
as $$
  select * from public.find_batas_das_klhk_by_point(input_lng, input_lat, feature_limit);
$$;

grant execute on function public.find_batas_das_klhk_by_point(integer, double precision, double precision) to anon, authenticated;

create or replace function public.find_batas_das_klhk_by_geometry(
  feature_limit integer,
  selection_geometry jsonb
)
returns table(feature jsonb, nama_das text, wil_kerja text)
language sql
security invoker
set search_path = public, extensions
as $$
  select * from public.find_batas_das_klhk_by_geometry(selection_geometry, feature_limit);
$$;

grant execute on function public.find_batas_das_klhk_by_geometry(integer, jsonb) to anon, authenticated;
