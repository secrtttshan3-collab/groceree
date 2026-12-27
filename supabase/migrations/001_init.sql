-- Nobody may touch a table directly. Everything goes through the functions granted at the end,
-- which run as the owner and check auth.uid() themselves.

-- Helpers ------------------------------------------------------------------

create function unit_type(u text) returns text
language sql immutable security definer set search_path = '' as $$
  select case when u in ('kg', 'g', 'guhit') then 'kilo' when u in ('L', 'mL', 'lapad') then 'litre'
    when u in ('piece', 'dozen') then 'piece' when u in ('bundle', 'pile', 'visit') then u end
$$;

-- How many kilos, litres or pieces one of it is, as in src/core/units.ts.
create function unit_size(u text) returns float8
language sql immutable security definer set search_path = '' as $$
  select case when u in ('g', 'mL') then 0.001 when u = 'guhit' then 0.1 when u = 'lapad' then 0.375 when u = 'dozen' then 12 else 1 end
$$;

create function clean(t text) returns text
language sql immutable security definer set search_path = '' as $$
  select btrim(regexp_replace(t, '\s+', ' ', 'g'))
$$;

-- What two spellings share when they are the same name.
create function same(t text) returns text
language sql immutable security definer set search_path = '' as $$
  select lower(regexp_replace(t, '\s', '', 'g'))
$$;

-- Tidies each name and drops the blank ones.
create function clean_names(n jsonb) returns jsonb
language sql immutable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, public.clean(value)), '{}') from jsonb_each_text(n) where public.clean(value) <> ''
$$;

create function valid_names(n jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select n <> '{}' and not exists (select 1 from jsonb_each(n)
    where key not in ('en', 'fil', 'ceb') or jsonb_typeof(value) <> 'string' or length(value #>> '{}') not between 1 and 60)
$$;

create function share_a_name(a jsonb, b jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select exists (select 1 from jsonb_each_text(a) x join jsonb_each_text(b) y on public.same(x.value) = public.same(y.value))
$$;

create function manila_today() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone 'Asia/Manila')::date
$$;

-- Tables -------------------------------------------------------------------

create table market (
  only_row boolean primary key default true check (only_row),
  name text not null check (length(name) between 1 and 60),
  lat float8 not null,
  lng float8 not null,
  sections jsonb not null check (jsonb_typeof(sections) = 'array')
);

create table items (
  id uuid primary key default gen_random_uuid(),
  names jsonb not null check (valid_names(names)),
  aliases text[] not null default '{}',
  type text not null check (type in ('fresh', 'packaged', 'service')),
  usual_unit text not null check (unit_type(usual_unit) is not null),
  merged_into uuid references items,
  hidden boolean not null default false,
  reviewed boolean not null default false,
  added_by uuid references auth.users on delete set null,
  added_on date not null default manila_today()
);

create table kinds (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references items,
  names jsonb not null check (valid_names(names)),
  merged_into uuid references kinds,
  hidden boolean not null default false,
  reviewed boolean not null default false,
  added_by uuid references auth.users on delete set null,
  added_on date not null default manila_today()
);

create table places (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('stall', 'shop')),
  label text not null check (length(label) between 1 and 60),
  section text check (length(section) between 1 and 60),
  lat float8 check (lat between -90 and 90),
  lng float8 check (lng between -180 and 180),
  merged_into uuid references places,
  hidden boolean not null default false,
  reviewed boolean not null default false,
  added_by uuid references auth.users on delete set null,
  added_on date not null default manila_today(),
  check (case type when 'stall' then section is not null else lat is not null and lng is not null end)
);

create table lists (
  id uuid primary key,
  owner uuid references auth.users on delete set null,
  bought_on date not null check (bought_on >= '1900-01-01'), -- also refuses -infinity
  shared boolean not null,
  finished boolean not null,
  updated_at timestamptz not null,
  -- Set: no shopper's list but the prices of a store at this place, and "shared" means the owner approved it.
  store_place uuid references places
);
create index on lists (owner);
create unique index on lists (owner) where store_place is not null;

create table lines (
  id uuid primary key,
  list_id uuid not null references lists on delete cascade,
  position int not null,
  item_id uuid not null references items,
  kind_id uuid references kinds,
  place_id uuid references places,
  -- The upper limits also refuse NaN and Infinity.
  wanted float8 not null check (wanted >= 0 and wanted < 1e9),
  amount float8 check (amount > 0 and amount < 1e9),
  unit text not null check (unit_type(unit) is not null),
  paid_centavos int check (paid_centavos > 0),
  ticked boolean not null,
  shared_on date, -- the day it first became public
  hidden boolean not null default false,
  checked_ok boolean not null default false,
  created_at timestamptz not null default now(),
  posted_on date, -- only on a store's own price: the day the store last said so
  -- What it is compared by: centavos for one kilo, litre, piece, bundle, pile or visit. Kept here, because working it out for every price at each visit is slow.
  per text not null generated always as (unit_type(unit)) stored,
  -- An amount near nothing would be an overflow, and stop everyone's prices from loading.
  price float8 generated always as (paid_centavos / (greatest(amount, 0.000001) * unit_size(unit))) stored,
  check (posted_on is null or (amount is not null and paid_centavos is not null and place_id is not null))
);
create index on lines (list_id);
create index on lines (place_id, item_id);

-- A store's photos. The id is all others get: the list's own id is the store's secret code.
create table store_photos (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists on delete cascade,
  jpeg bytea not null check (octet_length(jpeg) <= 153600 and substring(jpeg from 1 for 3) = '\xffd8ff'),
  added_on date not null default manila_today(),
  approved_at timestamptz -- null while it waits for the owner
);
create unique index on store_photos (list_id, (approved_at is null)); -- one public and one waiting

create table price_reports (
  line_id uuid references lines on delete cascade,
  reporter uuid references auth.users on delete cascade,
  reported_on date not null default manila_today(),
  primary key (line_id, reporter)
);

create table app_owner (user_id uuid primary key references auth.users on delete cascade);

alter table market enable row level security;
alter table items enable row level security;
alter table kinds enable row level security;
alter table places enable row level security;
alter table lists enable row level security;
alter table lines enable row level security;
alter table store_photos enable row level security;
alter table price_reports enable row level security;
alter table app_owner enable row level security;

-- Every line its person shares. This view and the next three are only for shared_prices, my_points and owner_queue, because their rows name the person.
create view shared_lines as
select l.*, coalesce(l.kind_id, l.item_id) as thing, s.owner, x.priced_on,
  x.priced_on >= (select manila_today()) - case i.type when 'fresh' then 7 when 'packaged' then 30 else 90 end as is_current,
  (select count(*) from price_reports r where r.line_id = l.id) as reports
from lines l join lists s on s.id = l.list_id join items i on i.id = l.item_id
join places p on p.id = l.place_id left join kinds k on k.id = l.kind_id
cross join lateral (select coalesce(l.posted_on, s.bought_on) as priced_on) x
where s.finished and s.shared and l.shared_on is not null and not l.hidden
  and not i.hidden and not p.hidden and not coalesce(k.hidden, false)
  and l.amount is not null and l.paid_centavos is not null;

-- The middle of what at least three people last paid; for an even number of people, the two in the middle.
-- Each counts once, or one person's many receipts could move it. Prices held back count too, so a real change of price shows once half the people pay it.
create view usual_prices as
select thing, per, count(*) as people,
  percentile_disc(0.5) within group (order by price) as low, -percentile_disc(0.5) within group (order by -price) as high
from (select distinct on (thing, per, owner) thing, per, price from shared_lines
  where is_current order by thing, per, owner, priced_on desc, created_at desc) each_person
group by thing, per having count(*) >= 3;

-- odd: under half or over double what is usual among four people or more, and nobody else paid about the same there.
-- Four, so two accounts cannot make an honest price look odd. A store's own price is never odd: the owner approved the store.
create view judged_lines as
select l.*, coalesce(l.price between u.low * 0.8 and u.high * 1.25, false) as is_usual,
  coalesce(u.people > 3 and l.price not between u.low / 2 and u.high * 2, false) and l.posted_on is null
  and not exists (select 1 from shared_lines o where o.place_id = l.place_id and o.item_id = l.item_id and o.thing = l.thing and o.per = l.per
    and o.owner is distinct from l.owner and o.price between l.price / 2 and l.price * 2) as odd
from shared_lines l left join usual_prices u on u.thing = l.thing and u.per = l.per;

-- Every line others may see. Two people can hide a price, but not one that is about the usual.
create view public_lines as
select * from judged_lines
where checked_ok or (not odd and (reports < 2 or is_usual));

-- Never add a column here that names a person or a list.
create view shared_prices as
select distinct on (item_id, kind_id, place_id, per)
  id as line_id, item_id, kind_id, place_id, amount, unit, paid_centavos, priced_on, posted_on is not null as by_store
from public_lines
-- On the same day, what a shopper paid says more than what the store asks.
order by item_id, kind_id, place_id, per, priced_on desc, posted_on is not null, created_at desc;

-- The photo others may see at each place. Never add a column here that names a person or a list.
create view public_photos as
select distinct on (s.store_place) f.id, s.store_place as place_id, f.added_on, f.jpeg
from store_photos f join lists s on s.id = f.list_id join places p on p.id = s.store_place
where f.approved_at is not null and s.shared and not p.hidden
order by s.store_place, f.approved_at desc; -- merged places can have two stores

-- Rows as the JSON in src/types.ts -----------------------------------------

create function item_json(i items) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'names', i.names, 'aliases', i.aliases, 'type', i.type, 'usualUnit', i.usual_unit,
    'mergedInto', i.merged_into, 'hidden', i.hidden)
$$;

create function kind_json(k kinds) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', k.id, 'itemId', k.item_id, 'names', k.names, 'mergedInto', k.merged_into, 'hidden', k.hidden)
$$;

create function place_json(p places) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'type', p.type, 'label', p.label, 'section', p.section, 'lat', p.lat, 'lng', p.lng,
    'mergedInto', p.merged_into, 'hidden', p.hidden)
$$;

-- The public photo of a store, or the one waiting for the owner.
create function photo_json(p_list uuid, p_waiting boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'date', added_on) from public.store_photos where list_id = p_list and (approved_at is null) = p_waiting
$$;

-- Who is asking ------------------------------------------------------------

create function signed_in() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  return auth.uid();
end $$;

create function is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner where user_id = auth.uid())
$$;

create function owner_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'owner only' using errcode = '42501'; end if;
end $$;

-- Called with the add lock held, so two adds cannot both take the last place.
create function check_add_limit(me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() and 50 <= (select count(*) from (
      select added_by, added_on from public.items union all select added_by, added_on from public.kinds
      union all select added_by, added_on from public.places) a
    where added_by = me and added_on = public.manila_today()) then
    raise exception 'daily limit: 50 new names and places';
  end if;
end $$;

-- Everyone -----------------------------------------------------------------

-- One JSON value, because Supabase cuts ordinary table reads off at 1,000 rows.
-- shortcut: sends the whole catalogue, split it past about 5,000 prices
create function catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'market', (select jsonb_build_object('name', name, 'lat', lat, 'lng', lng, 'sections', sections) from public.market),
    'items', (select coalesce(jsonb_agg(public.item_json(i)), '[]') from public.items i),
    'kinds', (select coalesce(jsonb_agg(public.kind_json(k)), '[]') from public.kinds k),
    'places', (select coalesce(jsonb_agg(public.place_json(p)), '[]') from public.places p),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('lineId', line_id, 'itemId', item_id, 'kindId', kind_id,
      'placeId', place_id, 'amount', amount, 'unit', unit, 'paid', paid_centavos, 'date', priced_on, 'byStore', by_store)), '[]') from public.shared_prices),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'placeId', place_id, 'date', added_on)), '[]') from public.public_photos))
$$;

-- Nothing unless it is public, or the store itself or the owner asks.
create function store_photo(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select replace(encode(f.jpeg, 'base64'), e'\n', '') from public.store_photos f join public.lists s on s.id = f.list_id
  where f.id = p_id and (f.id in (select id from public.public_photos) or s.owner = auth.uid() or public.is_owner())
$$;

-- Signed-in people ---------------------------------------------------------

-- All of them, or only the ones asked for.
create function my_lists(p_ids uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'date', s.bought_on, 'shared', s.shared, 'finished', s.finished, 'dirty', false,
    'updatedAt', to_char(s.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'itemId', l.item_id, 'kindId', l.kind_id,
      'wanted', l.wanted, 'unit', l.unit, 'bought', l.amount, 'paid', l.paid_centavos, 'placeId', l.place_id,
      'ticked', l.ticked) order by l.position), '[]') from public.lines l where l.list_id = s.id)
  ) order by s.bought_on desc, s.updated_at desc), '[]') from public.lists s
    where s.owner = me and s.store_place is null and (p_ids is null or s.id = any (p_ids)));
end $$;

create function save_list(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  today date := public.manila_today();
  v_id uuid := p->>'id';
  stored public.lists;
  held int;
begin
  if jsonb_array_length(p->'lines') > 300 then raise exception 'too many lines: 300 in one list'; end if;
  -- A far-off time would block every later edit.
  if (p->>'updatedAt')::timestamptz > now() + interval '1 day' then raise exception 'updatedAt is in the future'; end if;
  -- No merge may happen midway, and one person's saves take turns so the daily limit holds.
  perform pg_advisory_xact_lock_shared(1);
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));

  insert into public.lists (id, owner, bought_on, shared, finished, updated_at)
  values (v_id, me, least((p->>'date')::date, today), (p->>'shared')::boolean, (p->>'finished')::boolean, (p->>'updatedAt')::timestamptz)
  on conflict (id) do nothing;
  if found and (select count(*) from public.lists where owner = me) > 2000 then raise exception 'too many lists: 2000 for one person'; end if;
  select * into stored from public.lists where id = v_id for update;
  if stored.owner is distinct from me or stored.store_place is not null then raise exception 'not your list' using errcode = '42501'; end if;
  -- An older copy, or a phone that still has a finished receipt as its open list.
  if (p->>'updatedAt')::timestamptz < stored.updated_at or (stored.finished and not (p->>'finished')::boolean) then
    return jsonb_build_object('held', 0, 'ignored', true);
  end if;

  update public.lists set bought_on = least((p->>'date')::date, today), shared = (p->>'shared')::boolean,
    finished = (p->>'finished')::boolean, updated_at = (p->>'updatedAt')::timestamptz where id = v_id;
  delete from public.lines where list_id = v_id
    and id not in (select (x->>'id')::uuid from jsonb_array_elements(p->'lines') x);

  insert into public.lines as old (id, list_id, position, item_id, kind_id, place_id, wanted, amount, unit, paid_centavos, ticked)
  select (x->>'id')::uuid, v_id, n,
    coalesce((select merged_into from public.items where id = (x->>'itemId')::uuid), (x->>'itemId')::uuid),
    coalesce((select merged_into from public.kinds where id = (x->>'kindId')::uuid), (x->>'kindId')::uuid),
    coalesce((select merged_into from public.places where id = (x->>'placeId')::uuid), (x->>'placeId')::uuid),
    (x->>'wanted')::float8, (x->>'bought')::float8, x->>'unit', (x->>'paid')::int, (x->>'ticked')::boolean
  from jsonb_array_elements(p->'lines') with ordinality t(x, n)
  on conflict (id) do update set position = excluded.position, item_id = excluded.item_id, kind_id = excluded.kind_id,
    place_id = excluded.place_id, wanted = excluded.wanted, amount = excluded.amount, unit = excluded.unit,
    paid_centavos = excluded.paid_centavos, ticked = excluded.ticked,
    -- The owner approved the old price, not the new one.
    checked_ok = old.checked_ok and (old.item_id, old.kind_id, old.place_id, old.amount, old.unit, old.paid_centavos)
      is not distinct from (excluded.item_id, excluded.kind_id, excluded.place_id, excluded.amount, excluded.unit, excluded.paid_centavos)
  where old.list_id = v_id;
  -- Line ids are public, so one could be used to reach into someone else's receipt.
  if (select count(*) from public.lines where list_id = v_id) is distinct from jsonb_array_length(p->'lines') then
    raise exception 'a line belongs to another list' using errcode = '42501';
  end if;
  if exists (select 1 from public.lines l join public.kinds k on k.id = l.kind_id where l.list_id = v_id and k.item_id <> l.item_id) then
    raise exception 'a kind belongs to another item';
  end if;

  if not ((p->>'finished')::boolean and (p->>'shared')::boolean) then return jsonb_build_object('held', 0); end if;
  update public.lines set shared_on = today where id in (
    select id from public.lines
    where list_id = v_id and shared_on is null and amount is not null and paid_centavos is not null and place_id is not null
    order by position
    limit greatest(0, 100 - (select count(*) from public.lines l join public.lists s on s.id = l.list_id
      where s.owner = me and s.store_place is null and l.shared_on = today)));
  select count(*) into held from public.lines
    where list_id = v_id and shared_on is null and amount is not null and paid_centavos is not null and place_id is not null;
  return jsonb_build_object('held', held);
end $$;

create function delete_list(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  delete from public.lists where id = p_id and owner = me;
end $$;

-- The add functions keep the phone's id, so sending again after a lost reply finds the same row.
create function add_item(p jsonb, p_lang text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  new_names jsonb := public.clean_names(jsonb_build_object(p_lang, p->'names'->>p_lang));
  found_id uuid;
begin
  perform pg_advisory_xact_lock(1); -- two people adding the same name at once
  select coalesce(merged_into, id) into found_id from public.items
    where id = (p->>'id')::uuid or public.share_a_name(names, new_names)
      or exists (select 1 from unnest(aliases) a where public.same(a) = public.same(new_names->>p_lang))
    order by id = (p->>'id')::uuid desc nulls last, merged_into is not null, hidden limit 1;
  if found_id is not null then return found_id; end if;
  perform public.check_add_limit(me);
  insert into public.items (id, names, type, usual_unit, added_by)
  values (coalesce((p->>'id')::uuid, gen_random_uuid()), new_names, p->>'type', p->>'usualUnit', me) returning id into found_id;
  return found_id;
end $$;

create function add_kind(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  new_names jsonb := public.clean_names(p->'names');
  v_item uuid;
  found_id uuid;
begin
  perform pg_advisory_xact_lock(1);
  select coalesce(merged_into, id) into v_item from public.items where id = (p->>'itemId')::uuid;
  select coalesce(merged_into, id) into found_id from public.kinds
    where id = (p->>'id')::uuid or (item_id = v_item and public.share_a_name(names, new_names))
    order by id = (p->>'id')::uuid desc nulls last, merged_into is not null, hidden limit 1;
  if found_id is not null then return found_id; end if;
  perform public.check_add_limit(me);
  insert into public.kinds (id, item_id, names, added_by)
  values (coalesce((p->>'id')::uuid, gen_random_uuid()), v_item, new_names, me) returning id into found_id;
  return found_id;
end $$;

create function add_place(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  is_stall boolean := p->>'type' = 'stall';
  v_label text := public.clean(p->>'label');
  v_section text := case when is_stall then public.clean(p->>'section') end;
  v_lat float8 := case when not is_stall then (p->>'lat')::float8 end;
  v_lng float8 := case when not is_stall then (p->>'lng')::float8 end;
  found_id uuid;
begin
  perform pg_advisory_xact_lock(1);
  select coalesce(merged_into, id) into found_id from public.places
    where id = (p->>'id')::uuid or (type = p->>'type' and public.same(label) = public.same(v_label)
      and public.same(section) is not distinct from public.same(v_section))
    order by id = (p->>'id')::uuid desc nulls last, merged_into is not null, hidden limit 1;
  if found_id is not null then return found_id; end if;
  if not is_stall and (select 2 * 6371000 * asin(sqrt(
      sin(radians(v_lat - lat) / 2) ^ 2 + cos(radians(lat)) * cos(radians(v_lat)) * sin(radians(v_lng - lng) / 2) ^ 2)) <= 3000
      from public.market) is not true then
    raise exception 'too far from the market';
  end if;
  if is_stall and not exists (select 1 from public.market, jsonb_array_elements_text(sections) s where public.same(s) = public.same(v_section)) then
    raise exception 'unknown section';
  end if;
  perform public.check_add_limit(me);
  insert into public.places (id, type, label, section, lat, lng, added_by)
  values (coalesce((p->>'id')::uuid, gen_random_uuid()), p->>'type', v_label, v_section, v_lat, v_lng, me) returning id into found_id;
  return found_id;
end $$;

-- Fills in only the languages that have no name yet: just the owner changes a name. The owner gets it back to check.
create function add_names(p_type text, p_id uuid, p_names jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare n jsonb := public.clean_names(p_names);
begin
  perform public.signed_in();
  perform pg_advisory_xact_lock(1); -- no merge may happen midway
  case p_type
    when 'item' then update public.items set names = n || names, reviewed = false
      where id = (select coalesce(merged_into, id) from public.items where id = p_id) and not hidden and n || names <> names;
    when 'kind' then update public.kinds set names = n || names, reviewed = false
      where id = (select coalesce(merged_into, id) from public.kinds where id = p_id) and not hidden and n || names <> names;
    else raise exception 'unknown type %', p_type;
  end case;
end $$;

-- Says nothing when the line is not public, so it cannot be used to probe private receipts.
create function report_price(p_line uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0)); -- one person's reports take turns so the limit holds
  if not exists (select 1 from public.price_reports where line_id = p_line and reporter = me)
    and 30 <= (select count(*) from public.price_reports where reporter = me and reported_on = public.manila_today()) then
    raise exception 'daily limit: 30 reports';
  end if;
  insert into public.price_reports (line_id, reporter)
  select l.id, me from public.lines l join public.lists s on s.id = l.list_id
  where l.id = p_line and s.finished and s.shared and l.shared_on is not null
  on conflict do nothing;
end $$;

-- One point for each price others can see, once for the same thing at the same place on the same day.
create function my_points() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  month_start date := date_trunc('month', public.manila_today());
begin
  return (
    with earned as (
      select owner, min(shared_on) as on_day from public.judged_lines
      -- Old ones keep their point when prices rise or fall far from what was paid then.
      where owner is not null and posted_on is null and (checked_ok or ((not odd or not is_current) and (reports < 2 or is_usual)))
      group by owner, item_id, kind_id, place_id, per, priced_on
    ), this_month as (
      select owner, count(*) as n from earned where on_day >= month_start group by owner
    ), mine as (
      select (select count(*) from earned where owner = me) as total, coalesce((select n from this_month where owner = me), 0) as month
    )
    select jsonb_build_object('total', total, 'month', month,
      'place', (select count(*) + 1 from this_month where n > mine.month), 'of', (select count(*) from this_month)) from mine);
end $$;

-- A store's own prices and photo ------------------------------------------

create function my_store() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  return (select jsonb_build_object('id', s.id, 'placeId', s.store_place, 'approved', s.shared,
    'photo', public.photo_json(s.id, false), 'waitingPhoto', public.photo_json(s.id, true),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('lineId', l.id, 'itemId', l.item_id, 'kindId', l.kind_id,
      'placeId', l.place_id, 'amount', l.amount, 'unit', l.unit, 'paid', l.paid_centavos, 'date', l.posted_on, 'byStore', true)), '[]')
      from public.lines l where l.list_id = s.id)
  ) from public.lists s where s.owner = me and s.store_place is not null);
end $$;

-- delete_list closes it again.
create function open_store(p_place uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  v_place uuid;
begin
  perform pg_advisory_xact_lock(1); -- no merge or approval may happen midway
  select coalesce(merged_into, id) into v_place from public.places where id = p_place;
  if v_place is null then raise exception 'unknown place'; end if;
  if exists (select 1 from public.lists where store_place = v_place and shared and owner <> me) then
    raise exception 'this place already has a store';
  end if;
  insert into public.lists (id, owner, bought_on, shared, finished, updated_at, store_place)
  values (gen_random_uuid(), me, public.manila_today(), false, true, now(), v_place)
  on conflict (owner) where store_place is not null do nothing;
end $$;

-- Takes the place of the price it changes (lineId), and of any other for the same thing and type of unit.
create function save_store_price(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  today date := public.manila_today();
  store public.lists;
  v_item uuid := coalesce((select merged_into from public.items where id = (p->>'itemId')::uuid), (p->>'itemId')::uuid);
  v_kind uuid := coalesce((select merged_into from public.kinds where id = (p->>'kindId')::uuid), (p->>'kindId')::uuid);
  v_amount float8 := p->>'amount';
  v_unit text := p->>'unit';
  v_paid int := p->>'paid';
begin
  perform pg_advisory_xact_lock_shared(1);
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into store from public.lists where owner = me and store_place is not null;
  if not found then raise exception 'no store'; end if;
  if v_kind is not null and not exists (select 1 from public.kinds where id = v_kind and item_id = v_item) then
    raise exception 'a kind belongs to another item';
  end if;
  delete from public.lines where list_id = store.id
    and (id = (p->>'lineId')::uuid or (item_id = v_item and kind_id is not distinct from v_kind and public.unit_type(unit) = public.unit_type(v_unit)))
    and (item_id, kind_id, amount, unit, paid_centavos) is distinct from (v_item, v_kind, v_amount, v_unit, v_paid);
  -- The same price again stays the same line, or sending it twice would shake off its reports.
  update public.lines set posted_on = today where list_id = store.id
    and (item_id, kind_id, amount, unit, paid_centavos) is not distinct from (v_item, v_kind, v_amount, v_unit, v_paid);
  if found then return; end if;
  if (select count(*) from public.lines where list_id = store.id) >= 300 then raise exception 'too many prices: 300 for one store'; end if;
  insert into public.lines (id, list_id, position, item_id, kind_id, place_id, wanted, amount, unit, paid_centavos, ticked, shared_on, posted_on)
  values (gen_random_uuid(), store.id, 0, v_item, v_kind, store.store_place, v_amount, v_amount, v_unit, v_paid, true, today, today);
end $$;

create function remove_store_price(p_line uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  delete from public.lines l using public.lists s where l.id = p_line and s.id = l.list_id and s.owner = me and s.store_place is not null;
end $$;

create function confirm_store_prices() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  update public.lines l set posted_on = public.manila_today() from public.lists s
  where s.id = l.list_id and s.owner = me and s.store_place is not null;
end $$;

-- Waits for the owner. Takes the place of one already waiting; the public one stays up.
create function save_store_photo(p_jpeg text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.signed_in();
  store uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into store from public.lists where owner = me and store_place is not null;
  if not found then raise exception 'no store'; end if;
  delete from public.store_photos where list_id = store and approved_at is null;
  insert into public.store_photos (list_id, jpeg) values (store, decode(p_jpeg, 'base64'));
end $$;

create function remove_store_photo() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  delete from public.store_photos f using public.lists s where s.id = f.list_id and s.owner = me and s.store_place is not null;
end $$;

create function delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.signed_in();
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0)); -- no receipt may arrive midway
  delete from public.lists where owner = me and (store_place is not null or not (finished and shared));
  delete from public.lines l using public.lists s where s.id = l.list_id and s.owner = me
    and (l.shared_on is null or l.amount is null or l.paid_centavos is null or l.place_id is null);
  delete from public.lists s where s.owner = me and not exists (select 1 from public.lines where list_id = s.id);
  delete from auth.users where id = me; -- clears owner and added_by, and removes their reports
  if not found then raise exception 'account not found'; end if;
end $$;

-- The owner ----------------------------------------------------------------

create function owner_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.owner_only();
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(public.item_json(i)), '[]') from public.items i where not reviewed),
    'kinds', (select coalesce(jsonb_agg(public.kind_json(k)), '[]') from public.kinds k where not reviewed),
    'places', (select coalesce(jsonb_agg(public.place_json(p)), '[]') from public.places p where not reviewed),
    'stores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'placeId', store_place, 'approved', shared,
        'photo', public.photo_json(id, false), 'waitingPhoto', public.photo_json(id, true)) order by shared, updated_at), '[]')
      from public.lists where store_place is not null),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('lineId', id, 'itemId', item_id, 'kindId', kind_id,
        'placeId', place_id, 'amount', amount, 'unit', unit, 'paid', paid_centavos,
        'date', priced_on, 'byStore', posted_on is not null, 'reports', reports) order by reports desc, priced_on desc), '[]')
      from public.judged_lines where not checked_ok and (reports > 0 or (odd and is_current))));
end $$;

create function owner_rename(p_type text, p_id uuid, p_names jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare n jsonb := public.clean_names(p_names);
begin
  perform public.owner_only();
  case p_type
    when 'item' then update public.items set names = n, reviewed = true where id = p_id;
    when 'kind' then update public.kinds set names = n, reviewed = true where id = p_id;
    when 'place' then update public.places set label = coalesce(n->>'en', n->>'fil', n->>'ceb'), reviewed = true where id = p_id;
    else raise exception 'unknown type %', p_type;
  end case;
  if not found then raise exception 'not found'; end if;
end $$;

create function owner_merge(p_type text, p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  perform public.owner_only();
  perform pg_advisory_xact_lock(1); -- waits for saves in progress, so none keeps the old id
  -- Only live rows merge, so merged_into always leads straight to the last one.
  if p_from = p_into or not (case p_type
    when 'item' then (select count(*) = 2 from public.items where id in (p_from, p_into) and merged_into is null)
    when 'kind' then (select count(*) = 2 and count(distinct item_id) = 1 from public.kinds where id in (p_from, p_into) and merged_into is null)
    when 'place' then (select count(*) = 2 from public.places where id in (p_from, p_into) and merged_into is null)
    else false end)
  then raise exception 'cannot merge these'; end if;

  if p_type = 'item' then
    update public.items i set aliases = array(
        select distinct a from (select unnest(i.aliases || f.aliases) union select value from jsonb_each_text(f.names)) t(a)
        where a not in (select value from jsonb_each_text(i.names)))
      from public.items f where i.id = p_into and f.id = p_from;
    update public.items set merged_into = p_into, reviewed = true where id = p_from or merged_into = p_from;
    for k in
      select distinct on (f.id) f.id as old_id, t.id as new_id from public.kinds f
      join public.kinds t on t.item_id = p_into and t.merged_into is null and t.hidden = f.hidden and public.share_a_name(t.names, f.names)
      where f.item_id = p_from and f.merged_into is null
    loop
      update public.kinds set merged_into = k.new_id, reviewed = true where id = k.old_id or merged_into = k.old_id;
      update public.lines set kind_id = k.new_id where kind_id = k.old_id;
    end loop;
    update public.kinds set item_id = p_into where item_id = p_from;
    update public.lines set item_id = p_into where item_id = p_from;
  elsif p_type = 'kind' then
    update public.kinds set merged_into = p_into, reviewed = true where id = p_from or merged_into = p_from;
    update public.lines set kind_id = p_into where kind_id = p_from;
  else
    update public.places set merged_into = p_into, reviewed = true where id = p_from or merged_into = p_from;
    update public.lines set place_id = p_into where place_id = p_from;
    update public.lists set store_place = p_into where store_place = p_from;
  end if;
end $$;

create function owner_set_hidden(p_type text, p_id uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.owner_only();
  case p_type
    when 'item' then update public.items set hidden = p_hidden, reviewed = true where id = p_id;
    when 'kind' then update public.kinds set hidden = p_hidden, reviewed = true where id = p_id;
    when 'place' then update public.places set hidden = p_hidden, reviewed = true where id = p_id;
    when 'price' then update public.lines set hidden = p_hidden, checked_ok = not p_hidden where id = p_id;
    else raise exception 'unknown type %', p_type;
  end case;
  if not found then raise exception 'not found'; end if;
end $$;

-- Refuses a photo that is no longer the one waiting, so nothing the owner has not seen becomes public.
create function approve_photo(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_list uuid;
begin
  select list_id into v_list from public.store_photos where id = p_id and approved_at is null for update;
  if not found then raise exception 'the photo changed'; end if;
  delete from public.store_photos where list_id = v_list and approved_at is not null; -- first, or the index refuses two
  update public.store_photos set approved_at = now() where id = p_id;
end $$;

create function owner_set_photo(p_id uuid, p_approved boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.owner_only();
  if p_approved then
    perform public.approve_photo(p_id);
  else
    delete from public.store_photos where id = p_id;
    if not found then raise exception 'the photo changed'; end if;
  end if;
end $$;

-- Not approving a store removes it, so its person can ask again.
-- p_photo is the waiting photo the owner saw, approved together with the store.
create function owner_set_store(p_id uuid, p_approved boolean, p_photo uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.owner_only();
  perform pg_advisory_xact_lock(1);
  if not p_approved then
    delete from public.lists where id = p_id and store_place is not null;
  elsif exists (select 1 from public.lists a join public.lists b on b.store_place = a.store_place and b.id <> a.id and b.shared where a.id = p_id) then
    raise exception 'this place already has a store';
  else
    if (select id from public.store_photos where list_id = p_id and approved_at is null) is distinct from p_photo then
      raise exception 'the photo changed';
    end if;
    if p_photo is not null then perform public.approve_photo(p_photo); end if;
    update public.lists set shared = true where id = p_id and store_place is not null;
  end if;
  if not found then raise exception 'not found'; end if;
end $$;

-- Permissions --------------------------------------------------------------

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function catalog(), store_photo(uuid) to anon, authenticated;
grant execute on function my_lists(uuid[]), save_list(jsonb), delete_list(uuid), add_item(jsonb, text), add_kind(jsonb), add_names(text, uuid, jsonb), add_place(jsonb),
  report_price(uuid), my_points(), my_store(), open_store(uuid), save_store_price(jsonb), remove_store_price(uuid), confirm_store_prices(),
  save_store_photo(text), remove_store_photo(),
  delete_account(), is_owner(), owner_queue(), owner_rename(text, uuid, jsonb), owner_merge(text, uuid, uuid), owner_set_hidden(text, uuid, boolean),
  owner_set_store(uuid, boolean, uuid), owner_set_photo(uuid, boolean) to authenticated;
