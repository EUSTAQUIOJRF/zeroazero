-- Tudo em um arquivo, para colar no SQL Editor do Supabase (projeto de desenvolvimento).
-- Gerado por tools/build_apply_all.sh a partir de supabase/migrations/. Não edite à mão.

-- ===== 0001_schema.sql =====
-- Meio a Meio (produto) — esquema inicial.
-- Dinheiro: sempre centavos inteiros (bigint). Moeda principal do grupo = "base".
-- Escritas passam por funções (RPC) que validam plano, limite diário e permissões.

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  timezone     text not null default 'America/Sao_Paulo',
  locale       text not null default 'pt-BR' check (locale in ('pt-BR','en')),
  created_at   timestamptz not null default now()
);

create table public.groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 80),
  base_currency text not null check (base_currency ~ '^[A-Z]{3}$'),
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

-- Membro pode ser um usuário ou um "convidado sem conta" (user_id nulo).
-- seq define a ordem de entrada: é ela que decide quem recebe o centavo que sobra.
create table public.group_members (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups(id) on delete cascade,
  user_id      uuid references public.profiles(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role         text not null default 'member' check (role in ('owner','member')),
  seq          bigint generated always as identity,
  created_at   timestamptz not null default now()
);
create unique index group_members_one_per_user on public.group_members(group_id, user_id) where user_id is not null;
create index group_members_user on public.group_members(user_id);

create table public.categories (
  id       uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name     text not null check (char_length(name) between 1 and 40),
  emoji    text,
  unique (group_id, name)
);

create table public.expenses (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups(id) on delete cascade,
  created_by        uuid references public.profiles(id) on delete set null,
  paid_by           uuid not null references public.group_members(id),
  description       text not null check (char_length(description) between 1 and 200),
  amount_minor      bigint not null check (amount_minor > 0),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  rate              numeric(20,10) not null check (rate > 0),
  amount_base_minor bigint not null check (amount_base_minor > 0),
  spent_on          date not null,
  category_id       uuid references public.categories(id) on delete set null,
  notes             text not null default '',
  series_id         uuid,
  series_index      int,
  series_total      int,
  version           int not null default 1,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index expenses_group_date on public.expenses(group_id, spent_on) where deleted_at is null;

create table public.expense_shares (
  expense_id       uuid not null references public.expenses(id) on delete cascade,
  member_id        uuid not null references public.group_members(id),
  share_base_minor bigint not null check (share_base_minor >= 0),
  primary key (expense_id, member_id)
);

create table public.settlements (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups(id) on delete cascade,
  created_by        uuid references public.profiles(id) on delete set null,
  from_member       uuid not null references public.group_members(id),
  to_member         uuid not null references public.group_members(id),
  amount_minor      bigint not null check (amount_minor > 0),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  rate              numeric(20,10) not null check (rate > 0),
  amount_base_minor bigint not null check (amount_base_minor > 0),
  settled_on        date not null,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  check (from_member <> to_member)
);

-- Plano do usuário. Só o servidor escreve (webhook das lojas, com chave de serviço).
create table public.entitlements (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  plan       text not null default 'free' check (plan in ('free','premium')),
  expires_at timestamptz,
  source     text,
  updated_at timestamptz not null default now()
);

-- Contador do limite grátis: lançamentos criados por usuário e por dia (no fuso do usuário).
create table public.usage_daily (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day     date not null,
  count   int  not null default 0,
  primary key (user_id, day)
);

-- Cria perfil e plano grátis quando alguém se cadastra.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id) values (new.id);
  insert into public.entitlements(user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== 0002_rls.sql =====
-- Segurança por linha. Leitura: só membros do grupo. Escrita direta: nenhuma (só pelas funções).

create function public.is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members
                  where group_id = p_group and user_id = auth.uid());
$$;

create function public.is_premium(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.entitlements
                  where user_id = p_user and plan = 'premium'
                    and (expires_at is null or expires_at > now()));
$$;

alter table public.profiles       enable row level security;
alter table public.groups         enable row level security;
alter table public.group_members  enable row level security;
alter table public.categories     enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlements    enable row level security;
alter table public.entitlements   enable row level security;
alter table public.usage_daily    enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;

create policy profiles_own_select on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_own_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
grant select on public.profiles to authenticated;
grant update (display_name, timezone, locale) on public.profiles to authenticated;

create policy groups_member_select on public.groups for select to authenticated using (public.is_member(id));
create policy members_select on public.group_members for select to authenticated using (public.is_member(group_id));
create policy categories_select on public.categories for select to authenticated using (public.is_member(group_id));
create policy expenses_select on public.expenses for select to authenticated using (public.is_member(group_id));
create policy shares_select on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_member(e.group_id)));
create policy settlements_select on public.settlements for select to authenticated using (public.is_member(group_id));
create policy entitlements_own_select on public.entitlements for select to authenticated using (user_id = auth.uid());
create policy usage_own_select on public.usage_daily for select to authenticated using (user_id = auth.uid());

grant select on public.groups, public.group_members, public.categories, public.expenses,
                public.expense_shares, public.settlements, public.entitlements, public.usage_daily
  to authenticated;
-- Sem INSERT/UPDATE/DELETE nas demais tabelas: tudo passa pelas funções do arquivo 0003.

-- As políticas acima chamam estas funções com o usuário logado.
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_premium(uuid) to authenticated;

-- ===== 0003_functions.sql =====
-- Funções de escrita e leitura. Todas "security definer": rodam com permissão do dono
-- e fazem as próprias verificações. Erros usam mensagens fixas que o app traduz:
--   NOT_AUTHENTICATED, NOT_MEMBER, DAILY_LIMIT, PREMIUM_REQUIRED:<recurso>,
--   INVALID:<motivo>, CONFLICT, NOT_FOUND

create function public.free_daily_limit() returns int language sql immutable as $$ select 2 $$;

create function public._uid() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  return u;
end $$;

create function public._require_member(p_group uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from group_members where group_id = p_group and user_id = public._uid()) then
    raise exception 'NOT_MEMBER' using errcode = 'P0001';
  end if;
end $$;

-- Valida uma linha de lançamento: moeda/cotação, conversão, partes e membros.
create function public._check_row(p_group uuid, p_base text, p_currency text, p_rate numeric,
                                  p_amount bigint, p_amount_base bigint, p_shares jsonb)
returns void language plpgsql stable security definer set search_path = public as $$
declare total bigint := 0; n int := 0; bad int;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID:amount' using errcode = 'P0001'; end if;
  if p_currency = p_base and p_rate <> 1 then raise exception 'INVALID:rate_base' using errcode = 'P0001'; end if;
  if p_amount_base <> round(p_amount * p_rate) then raise exception 'INVALID:amount_base' using errcode = 'P0001'; end if;
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'INVALID:shares' using errcode = 'P0001';
  end if;
  select coalesce(sum((s->>'share_base_minor')::bigint), 0), count(*), count(distinct s->>'member_id')
    into total, n, bad from jsonb_array_elements(p_shares) s;
  if n <> bad then raise exception 'INVALID:shares_duplicate' using errcode = 'P0001'; end if;
  if total <> p_amount_base then raise exception 'INVALID:shares_sum' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p_shares) s where (s->>'share_base_minor')::bigint < 0) then
    raise exception 'INVALID:shares_negative' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_shares) s
              where not exists (select 1 from group_members m
                                 where m.id = (s->>'member_id')::uuid and m.group_id = p_group)) then
    raise exception 'INVALID:shares_member' using errcode = 'P0001';
  end if;
end $$;

create function public._check_date(p_date date) returns void language plpgsql immutable as $$
begin
  if p_date is null or p_date < date '2000-01-01' or p_date > current_date + 2200 then
    raise exception 'INVALID:date' using errcode = 'P0001';
  end if;
end $$;

-- ---------- grupos ----------

create function public.create_group(p_name text, p_base_currency text, p_my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); g uuid;
begin
  insert into groups(name, base_currency, created_by) values (p_name, upper(p_base_currency), u) returning id into g;
  insert into group_members(group_id, user_id, display_name, role) values (g, u, p_my_name, 'owner');
  return g;
end $$;

-- Convidado sem conta: existe só pelo nome.
create function public.add_guest_member(p_group uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  perform public._require_member(p_group);
  if (select count(*) from group_members where group_id = p_group) >= 50 then
    raise exception 'INVALID:too_many_members' using errcode = 'P0001';
  end if;
  insert into group_members(group_id, display_name) values (p_group, p_name) returning id into m;
  return m;
end $$;

-- ---------- lançamentos ----------

-- p_rows: [{amount_minor, amount_base_minor, spent_on, shares:[{member_id, share_base_minor}]}]
-- Uma linha = despesa simples. Várias linhas = parcelas mensais (conta como UM lançamento no limite diário).
create function public.create_expense(p_group uuid, p_paid_by uuid, p_description text, p_currency text,
                                      p_rate numeric, p_category uuid, p_notes text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  u uuid := public._uid(); base text; premium boolean; tz text; d date; c int;
  n int; i int := 0; r jsonb; sid uuid; ids uuid[] := '{}'; eid uuid; s jsonb;
begin
  perform public._require_member(p_group);
  select base_currency into base from groups where id = p_group;
  premium := public.is_premium(u);
  n := coalesce(jsonb_array_length(p_rows), 0);
  if n < 1 or n > 60 then raise exception 'INVALID:rows' using errcode = 'P0001'; end if;
  if not exists (select 1 from group_members where id = p_paid_by and group_id = p_group) then
    raise exception 'INVALID:paid_by' using errcode = 'P0001';
  end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and group_id = p_group) then
    raise exception 'INVALID:category' using errcode = 'P0001';
  end if;
  if not premium and n > 1 then raise exception 'PREMIUM_REQUIRED:installments' using errcode = 'P0001'; end if;
  if not premium and p_currency <> base then raise exception 'PREMIUM_REQUIRED:multicurrency' using errcode = 'P0001'; end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    perform public._check_date((r->>'spent_on')::date);
    perform public._check_row(p_group, base, p_currency, p_rate, (r->>'amount_minor')::bigint,
                              (r->>'amount_base_minor')::bigint, r->'shares');
  end loop;

  -- Limite diário: atômico, no fuso do usuário. Premium só registra o uso.
  select timezone into tz from profiles where id = u;
  d := (now() at time zone tz)::date;
  if premium then
    insert into usage_daily(user_id, day, count) values (u, d, 1)
      on conflict (user_id, day) do update set count = usage_daily.count + 1;
  else
    insert into usage_daily(user_id, day, count) values (u, d, 1)
      on conflict (user_id, day) do update set count = usage_daily.count + 1
      where usage_daily.count < public.free_daily_limit()
      returning count into c;
    if c is null then raise exception 'DAILY_LIMIT' using errcode = 'P0001'; end if;
  end if;

  if n > 1 then sid := gen_random_uuid(); end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    insert into expenses(group_id, created_by, paid_by, description, amount_minor, currency, rate,
                         amount_base_minor, spent_on, category_id, notes, series_id, series_index, series_total)
    values (p_group, u, p_paid_by, p_description, (r->>'amount_minor')::bigint, p_currency, p_rate,
            (r->>'amount_base_minor')::bigint, (r->>'spent_on')::date, p_category, coalesce(p_notes, ''),
            sid, case when n > 1 then i end, case when n > 1 then n end)
    returning id into eid;
    for s in select * from jsonb_array_elements(r->'shares') loop
      insert into expense_shares(expense_id, member_id, share_base_minor)
      values (eid, (s->>'member_id')::uuid, (s->>'share_base_minor')::bigint);
    end loop;
    ids := ids || eid;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids));
end $$;

-- Edição não conta no limite. Precisa da versão que o app viu, para detectar conflito.
create function public.update_expense(p_id uuid, p_expected_version int, p_paid_by uuid, p_description text,
                                      p_currency text, p_rate numeric, p_category uuid, p_notes text, p_row jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare e expenses; base text; s jsonb; v int;
begin
  select * into e from expenses where id = p_id and deleted_at is null for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(e.group_id);
  if e.version <> p_expected_version then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  select base_currency into base from groups where id = e.group_id;
  if p_currency <> base and not public.is_premium(public._uid()) then
    raise exception 'PREMIUM_REQUIRED:multicurrency' using errcode = 'P0001';
  end if;
  if not exists (select 1 from group_members where id = p_paid_by and group_id = e.group_id) then
    raise exception 'INVALID:paid_by' using errcode = 'P0001';
  end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and group_id = e.group_id) then
    raise exception 'INVALID:category' using errcode = 'P0001';
  end if;
  perform public._check_date((p_row->>'spent_on')::date);
  perform public._check_row(e.group_id, base, p_currency, p_rate, (p_row->>'amount_minor')::bigint,
                            (p_row->>'amount_base_minor')::bigint, p_row->'shares');
  update expenses set paid_by = p_paid_by, description = p_description, amount_minor = (p_row->>'amount_minor')::bigint,
         currency = p_currency, rate = p_rate, amount_base_minor = (p_row->>'amount_base_minor')::bigint,
         spent_on = (p_row->>'spent_on')::date, category_id = p_category, notes = coalesce(p_notes, ''),
         version = version + 1, updated_at = now()
   where id = p_id returning version into v;
  delete from expense_shares where expense_id = p_id;
  for s in select * from jsonb_array_elements(p_row->'shares') loop
    insert into expense_shares(expense_id, member_id, share_base_minor)
    values (p_id, (s->>'member_id')::uuid, (s->>'share_base_minor')::bigint);
  end loop;
  return v;
end $$;

create function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from expenses where id = p_id and deleted_at is null;
  if g is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(g);
  update expenses set deleted_at = now(), version = version + 1, updated_at = now() where id = p_id;
end $$;

-- Acerto não conta no limite diário (ninguém fica impedido de quitar uma dívida).
create function public.create_settlement(p_group uuid, p_from uuid, p_to uuid, p_amount_minor bigint,
                                         p_currency text, p_rate numeric, p_amount_base_minor bigint, p_settled_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); base text; new_id uuid;
begin
  perform public._require_member(p_group);
  select base_currency into base from groups where groups.id = p_group;
  if p_currency <> base and not public.is_premium(u) then
    raise exception 'PREMIUM_REQUIRED:multicurrency' using errcode = 'P0001';
  end if;
  if p_currency = base and p_rate <> 1 then raise exception 'INVALID:rate_base' using errcode = 'P0001'; end if;
  if p_amount_minor <= 0 or p_amount_base_minor <> round(p_amount_minor * p_rate) then
    raise exception 'INVALID:amount_base' using errcode = 'P0001';
  end if;
  if p_from = p_to or (select count(*) from group_members where group_id = p_group and id in (p_from, p_to)) <> 2 then
    raise exception 'INVALID:members' using errcode = 'P0001';
  end if;
  perform public._check_date(p_settled_on);
  insert into settlements(group_id, created_by, from_member, to_member, amount_minor, currency, rate, amount_base_minor, settled_on)
  values (p_group, u, p_from, p_to, p_amount_minor, p_currency, p_rate, p_amount_base_minor, p_settled_on)
  returning settlements.id into new_id;
  return new_id;
end $$;

create function public.delete_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from settlements where id = p_id and deleted_at is null;
  if g is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(g);
  update settlements set deleted_at = now() where id = p_id;
end $$;

-- ---------- leitura ----------

-- Saldo líquido por membro na moeda principal. Positivo = tem a receber. Mesma regra do pacote core:
-- ignora excluídos e datas futuras (no fuso do usuário).
create function public.get_balances(p_group uuid)
returns table(member_id uuid, display_name text, net_minor bigint)
language plpgsql stable security definer set search_path = public as $$
declare today date;
begin
  perform public._require_member(p_group);
  select (now() at time zone p.timezone)::date into today from profiles p where p.id = public._uid();
  return query
  with moves as (
    select e.paid_by as m, e.amount_base_minor as v from expenses e
      where e.group_id = p_group and e.deleted_at is null and e.spent_on <= today
    union all
    select s.member_id, -s.share_base_minor from expense_shares s join expenses e on e.id = s.expense_id
      where e.group_id = p_group and e.deleted_at is null and e.spent_on <= today
    union all
    select t.from_member, t.amount_base_minor from settlements t
      where t.group_id = p_group and t.deleted_at is null and t.settled_on <= today
    union all
    select t.to_member, -t.amount_base_minor from settlements t
      where t.group_id = p_group and t.deleted_at is null and t.settled_on <= today
  )
  select gm.id, gm.display_name, coalesce(sum(mv.v), 0)::bigint
    from group_members gm left join moves mv on mv.m = gm.id
   where gm.group_id = p_group
   group by gm.id, gm.display_name, gm.seq
   order by gm.seq;
end $$;

create function public.my_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); tz text; d date; used int; prem boolean := public.is_premium(u);
begin
  select timezone into tz from profiles where id = u;
  d := (now() at time zone tz)::date;
  select coalesce(count, 0) into used from usage_daily where user_id = u and day = d;
  return jsonb_build_object('plan', case when prem then 'premium' else 'free' end,
                            'used_today', coalesce(used, 0),
                            'daily_limit', case when prem then null else public.free_daily_limit() end);
end $$;

-- Exclusão de conta (exigência das lojas). Seus lançamentos ficam no grupo; você vira um convidado sem conta.
create function public.delete_account() returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  delete from auth.users where id = u;   -- apaga perfil, plano e contador em cascata; membros viram convidados
end $$;

-- Permissões: só o que o app chama. As internas (_*) ficam fechadas.
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname not in ('is_member','is_premium','handle_new_user')
  loop
    execute format('revoke all on function %s from public, anon', f);
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in
              ('create_group','add_guest_member','create_expense','update_expense','delete_expense',
               'create_settlement','delete_settlement','get_balances','my_usage','delete_account','free_daily_limit')
  loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ===== 0004_invites.sql =====
-- Convite por código/link. Quem tem o código entra no grupo (válido por 7 dias).
create table public.invites (
  code       text primary key,
  group_id   uuid not null references public.groups(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;   -- ninguém lê códigos direto; só as funções

create function public.create_invite(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  perform public._require_member(p_group);
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);   -- 16 caracteres hex, aleatório
  insert into invites(code, group_id, created_by) values (c, p_group, public._uid());
  return c;
end $$;

-- p_claim_member: assume o lugar de um convidado sem conta que já existe no grupo (mantém o histórico).
create function public.join_group(p_code text, p_name text, p_claim_member uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); g uuid; m uuid;
begin
  select group_id into g from invites where code = p_code and expires_at > now();
  if g is null then raise exception 'INVALID:invite' using errcode = 'P0001'; end if;
  select id into m from group_members where group_id = g and user_id = u;
  if m is not null then return g; end if;
  if p_claim_member is not null then
    update group_members set user_id = u, display_name = p_name
     where id = p_claim_member and group_id = g and user_id is null returning id into m;
    if m is null then raise exception 'INVALID:claim' using errcode = 'P0001'; end if;
  else
    if (select count(*) from group_members where group_id = g) >= 50 then
      raise exception 'INVALID:too_many_members' using errcode = 'P0001';
    end if;
    insert into group_members(group_id, user_id, display_name) values (g, u, p_name);
  end if;
  return g;
end $$;

revoke all on function public.create_invite(uuid), public.join_group(text, text, uuid) from public, anon;
grant execute on function public.create_invite(uuid), public.join_group(text, text, uuid) to authenticated;

-- ===== 0005_limite_3.sql =====
-- Limite do plano grátis: 3 lançamentos por dia (antes 2). Decisão de 16/12/2026.
-- Só troca o valor; as permissões da função e a regra de contagem continuam as mesmas.
create or replace function public.free_daily_limit() returns int language sql immutable as $$ select 3 $$;

-- ===== 0006_invite_preview.sql =====
-- Prévia do convite: quem tem o código vê o nome do grupo e os convidados sem conta (para assumir o seu lugar).
-- Só funciona com código válido e não expirado; ninguém consegue listar grupos por aqui.
create function public.invite_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g uuid; gname text;
begin
  perform public._uid();
  select i.group_id, gr.name into g, gname
    from invites i join groups gr on gr.id = i.group_id
   where i.code = p_code and i.expires_at > now();
  if g is null then raise exception 'INVALID:invite' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'group_name', gname,
    'guests', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'display_name', m.display_name) order by m.seq)
                          from group_members m where m.group_id = g and m.user_id is null), '[]'::jsonb));
end $$;

revoke all on function public.invite_preview(text) from public, anon;
grant execute on function public.invite_preview(text) to authenticated;

-- ===== 0007_ping.sql =====
-- Ping diário para o projeto não ser pausado por inatividade (plano grátis do Supabase).
-- Não lê nem grava dado nenhum: só devolve 'ok'. Pode ser chamada sem login.
create function public.ping() returns text language sql stable as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;

-- ===== 0008_categorias.sql =====
-- Categorias padrão. O nome guardado é uma chave estável (groceries, home...) que o app traduz;
-- um nome fora dessa lista (categoria personalizada, no futuro) aparece como está.
create or replace function public._seed_categories(p_group uuid) returns void
language sql security definer set search_path = public as $$
  insert into categories(group_id, name)
  select p_group, k from unnest(array['groceries','home','transport','food','leisure','health','travel','other']) k
  on conflict (group_id, name) do nothing
$$;
revoke all on function public._seed_categories(uuid) from public, anon, authenticated;

create or replace function public.create_group(p_name text, p_base_currency text, p_my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); g uuid;
begin
  insert into groups(name, base_currency, created_by) values (p_name, upper(p_base_currency), u) returning id into g;
  insert into group_members(group_id, user_id, display_name, role) values (g, u, p_my_name, 'owner');
  perform public._seed_categories(g);
  return g;
end $$;

-- Grupos que já existem também ganham as categorias.
select public._seed_categories(id) from public.groups;

-- ===== 0009_categorias_editar.sql =====
-- Criar, renomear e apagar categorias do grupo (qualquer membro).
create or replace function public.save_category(p_group uuid, p_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, '')); r uuid;
begin
  perform public._require_member(p_group);
  if char_length(n) < 1 or char_length(n) > 40 then raise exception 'INVALID:name' using errcode = 'P0001'; end if;
  if exists (select 1 from categories where group_id = p_group and lower(name) = lower(n) and id is distinct from p_id) then
    raise exception 'INVALID:duplicate' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into categories(group_id, name) values (p_group, n) returning id into r;
  else
    update categories set name = n where id = p_id and group_id = p_group returning id into r;
    if r is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  return r;
end $$;

-- Apagar: as despesas dessa categoria ficam sem categoria (on delete set null).
create or replace function public.delete_category(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from categories where id = p_id;
  if g is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(g);
  delete from categories where id = p_id;
end $$;

revoke all on function public.save_category(uuid, uuid, text), public.delete_category(uuid) from public, anon;
grant execute on function public.save_category(uuid, uuid, text), public.delete_category(uuid) to authenticated;

-- ===== 0010_categoria_emoji.sql =====
-- Emoji opcional por categoria (a coluna categories.emoji já existe). Troca save_category por uma versão com emoji.
drop function if exists public.save_category(uuid, uuid, text);

create or replace function public.save_category(p_group uuid, p_id uuid, p_name text, p_emoji text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, '')); em text := nullif(btrim(coalesce(p_emoji, '')), ''); r uuid;
begin
  perform public._require_member(p_group);
  if char_length(n) < 1 or char_length(n) > 40 then raise exception 'INVALID:name' using errcode = 'P0001'; end if;
  if em is not null and char_length(em) > 8 then raise exception 'INVALID:emoji' using errcode = 'P0001'; end if;
  if exists (select 1 from categories where group_id = p_group and lower(name) = lower(n) and id is distinct from p_id) then
    raise exception 'INVALID:duplicate' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into categories(group_id, name, emoji) values (p_group, n, em) returning id into r;
  else
    update categories set name = n, emoji = em where id = p_id and group_id = p_group returning id into r;
    if r is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  return r;
end $$;

revoke all on function public.save_category(uuid, uuid, text, text) from public, anon;
grant execute on function public.save_category(uuid, uuid, text, text) to authenticated;

-- ===== 0011_ajustes_grupo.sql =====
-- Ajustes do grupo: renomear, trocar a moeda principal (só se ainda não há lançamentos) e excluir.
-- Só o criador (owner) faz isso. Erros: NOT_MEMBER, FORBIDDEN, INVALID:name|currency|has_data.

create or replace function public._require_owner(p_group uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_member(p_group);
  if not exists (select 1 from group_members where group_id = p_group and user_id = public._uid() and role = 'owner') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public._require_owner(uuid) from public, anon, authenticated;

create or replace function public.rename_group(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  perform public._require_owner(p_group);
  if char_length(n) < 1 or char_length(n) > 80 then raise exception 'INVALID:name' using errcode = 'P0001'; end if;
  update groups set name = n where id = p_group;
end $$;

-- A moeda principal só muda enquanto o grupo está vazio: os valores já lançados estão na moeda antiga.
create or replace function public.set_group_currency(p_group uuid, p_currency text) returns void
language plpgsql security definer set search_path = public as $$
declare c text := upper(btrim(coalesce(p_currency, '')));
begin
  perform public._require_owner(p_group);
  if c !~ '^[A-Z]{3}$' then raise exception 'INVALID:currency' using errcode = 'P0001'; end if;
  if exists (select 1 from expenses where group_id = p_group and deleted_at is null)
     or exists (select 1 from settlements where group_id = p_group and deleted_at is null) then
    raise exception 'INVALID:has_data' using errcode = 'P0001';
  end if;
  update groups set base_currency = c where id = p_group;
end $$;

-- Exclui o grupo inteiro (membros, despesas, acertos, categorias e convites vão junto). Não dá para desfazer.
create or replace function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_owner(p_group);
  -- despesas e acertos apontam para os membros: saem primeiro (as partes das despesas vão em cascata)
  delete from expenses where group_id = p_group;
  delete from settlements where group_id = p_group;
  delete from groups where id = p_group;
end $$;

revoke all on function public.rename_group(uuid, text), public.set_group_currency(uuid, text), public.delete_group(uuid) from public, anon;
grant execute on function public.rename_group(uuid, text), public.set_group_currency(uuid, text), public.delete_group(uuid) to authenticated;

-- ===== 0012_excluir_conta.sql =====
-- Exclusão de conta mais cuidadosa: ninguém fica com um grupo sem dono.
--  * grupo onde você é dono e há outra pessoa com conta: o membro mais antigo vira dono;
--  * grupo onde só você tem conta (os outros são convidados sem conta): o grupo é excluído junto;
--  * nos demais, você continua nas despesas como convidado (nome e saldo ficam).
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); g record; nxt uuid;
begin
  for g in select group_id from group_members where user_id = u and role = 'owner' loop
    select id into nxt from group_members
     where group_id = g.group_id and user_id is not null and user_id <> u order by seq limit 1;
    if nxt is not null then
      update group_members set role = 'owner' where id = nxt;
    else
      delete from expenses where group_id = g.group_id;
      delete from settlements where group_id = g.group_id;
      delete from groups where id = g.group_id;
    end if;
  end loop;
  update group_members set role = 'member' where user_id = u;
  delete from auth.users where id = u;   -- apaga perfil, plano e contador em cascata; membros viram convidados
end $$;

-- ===== 0013_pix.sql =====
-- Chave Pix opcional no perfil; só os membros de um grupo veem a chave dos outros membros desse grupo.
alter table public.profiles add column if not exists pix_key text;

create or replace function public.set_pix_key(p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); k text := nullif(btrim(coalesce(p_key, '')), '');
begin
  if k is not null and char_length(k) > 77 then raise exception 'INVALID:pix'; end if;
  update profiles set pix_key = k where id = u;
end $$;

create or replace function public.my_pix() returns text
language sql stable security definer set search_path = public as $$
  select pix_key from profiles where id = public._uid();
$$;

create or replace function public.group_pix(p_group uuid) returns table(member_id uuid, pix_key text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_member(p_group);
  return query
    select gm.id, p.pix_key from group_members gm join profiles p on p.id = gm.user_id
     where gm.group_id = p_group and p.pix_key is not null;
end $$;

revoke all on function public.set_pix_key(text), public.my_pix(), public.group_pix(uuid) from public, anon;
grant execute on function public.set_pix_key(text), public.my_pix(), public.group_pix(uuid) to authenticated;

-- ===== 0014_pix_convidado.sql =====
-- Chave Pix de convidados (sem conta): qualquer membro do grupo pode cadastrar/corrigir.
alter table public.group_members add column if not exists pix_key text;

create or replace function public.set_guest_pix(p_member uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid; uid uuid; k text := nullif(btrim(coalesce(p_key, '')), '');
begin
  select group_id, user_id into g, uid from group_members where id = p_member;
  if g is null then raise exception 'NOT_FOUND'; end if;
  perform public._require_member(g);
  if uid is not null then raise exception 'FORBIDDEN'; end if;   -- quem tem conta cadastra a própria chave
  if k is not null and char_length(k) > 77 then raise exception 'INVALID:pix'; end if;
  update group_members set pix_key = k where id = p_member;
end $$;

-- ao vincular uma conta a um convidado, vale a chave do perfil
create or replace function public.group_pix(p_group uuid) returns table(member_id uuid, pix_key text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_member(p_group);
  return query
    select gm.id, case when gm.user_id is null then gm.pix_key else p.pix_key end
      from group_members gm left join profiles p on p.id = gm.user_id
     where gm.group_id = p_group
       and (case when gm.user_id is null then gm.pix_key else p.pix_key end) is not null;
end $$;

revoke all on function public.set_guest_pix(uuid, text) from public, anon;
grant execute on function public.set_guest_pix(uuid, text) to authenticated;

-- ===== 0015_atividade_desfazer.sql =====
-- Histórico de atividades do grupo + desfazer exclusão de despesa.
create table if not exists public.activity (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  actor      uuid references public.profiles(id) on delete set null,
  kind       text not null,
  entity_id  uuid,
  series_id  uuid,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_group_time on public.activity(group_id, created_at desc);
alter table public.activity enable row level security;
drop policy if exists activity_select on public.activity;
create policy activity_select on public.activity for select to authenticated using (public.is_member(group_id));
grant select on public.activity to authenticated;

create or replace function public._log_expense() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; e public.expenses;
begin
  if tg_op = 'INSERT' then
    k := 'expense_added'; e := new;
  else
    e := new;
    if old.deleted_at is null and new.deleted_at is not null then k := 'expense_deleted';
    elsif old.deleted_at is not null and new.deleted_at is null then k := 'expense_restored';
    elsif (old.description, old.amount_minor, old.paid_by, old.spent_on, old.category_id, old.notes, old.currency)
          is distinct from (new.description, new.amount_minor, new.paid_by, new.spent_on, new.category_id, new.notes, new.currency)
      then k := 'expense_edited';
    else return null; end if;
  end if;
  -- parcelas: um registro por série (as N linhas entram juntas)
  if e.series_id is not null and exists (
       select 1 from activity a where a.group_id = e.group_id and a.kind = k and a.series_id = e.series_id
          and a.created_at > now() - interval '30 seconds') then
    return null;
  end if;
  insert into activity(group_id, actor, kind, entity_id, series_id, data)
  values (e.group_id, auth.uid(), k, e.id, e.series_id,
          jsonb_build_object('description', e.description, 'amount_minor', e.amount_minor, 'currency', e.currency,
                             'amount_base_minor', e.amount_base_minor, 'series_total', e.series_total));
  return null;
end $$;

drop trigger if exists expenses_log on public.expenses;
create trigger expenses_log after insert or update on public.expenses for each row execute function public._log_expense();

create or replace function public._log_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if tg_op = 'INSERT' then k := 'settled';
  elsif old.deleted_at is null and new.deleted_at is not null then k := 'settle_undone';
  else return null; end if;
  insert into activity(group_id, actor, kind, entity_id, data)
  values (new.group_id, auth.uid(), k, new.id,
          jsonb_build_object('from', new.from_member, 'to', new.to_member, 'amount_base_minor', new.amount_base_minor));
  return null;
end $$;

drop trigger if exists settlements_log on public.settlements;
create trigger settlements_log after insert or update on public.settlements for each row execute function public._log_settlement();

-- Desfazer exclusão (uma despesa ou todas as parcelas de uma série).
create or replace function public.restore_expenses(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid; n int;
begin
  perform public._uid();
  if p_ids is null or array_length(p_ids, 1) is null or array_length(p_ids, 1) > 60 then raise exception 'INVALID:ids'; end if;
  if (select count(distinct group_id) from expenses where id = any(p_ids)) <> 1 then raise exception 'NOT_FOUND'; end if;
  select distinct group_id into g from expenses where id = any(p_ids);
  perform public._require_member(g);
  update expenses set deleted_at = null, version = version + 1, updated_at = now()
   where id = any(p_ids) and deleted_at is not null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'NOT_FOUND'; end if;
end $$;

revoke all on function public.restore_expenses(uuid[]) from public, anon;
grant execute on function public.restore_expenses(uuid[]) to authenticated;

-- ===== 0016_assinaturas.sql =====
-- Assinaturas: o RevenueCat avisa (webhook) e a função abaixo atualiza o plano.
-- Só a chave de serviço (a Edge Function) pode chamar; o app nunca escreve em entitlements.
alter table public.entitlements add column if not exists rc_event_ms bigint;

create or replace function public.apply_rc_event(
  p_user uuid, p_active boolean, p_expires timestamptz, p_event_ms bigint, p_source text
) returns text
language plpgsql security definer set search_path = public as $$
declare cur bigint; found_row boolean;
begin
  select rc_event_ms, true into cur, found_row from entitlements where user_id = p_user for update;
  if not coalesce(found_row, false) then return 'unknown_user'; end if;
  -- ignora aviso mais antigo que o último aplicado (entrega fora de ordem)
  if cur is not null and p_event_ms < cur then return 'stale'; end if;
  update entitlements
     set plan = case when p_active then 'premium' else 'free' end,
         expires_at = p_expires,
         source = p_source,
         rc_event_ms = p_event_ms,
         updated_at = now()
   where user_id = p_user;
  return 'ok';
end $$;

revoke all on function public.apply_rc_event(uuid, boolean, timestamptz, bigint, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apply_rc_event(uuid, boolean, timestamptz, bigint, text) to service_role;
  end if;
end $$;

-- ===== 0017_pix_varias_chaves.sql =====
-- Várias chaves Pix por pessoa: uma de cada tipo (CPF/CNPJ, celular, e-mail, aleatória).
create or replace function public._pix_kind(k text) returns text language sql immutable as $$
  select case when k like '%@%' then 'email' when k like '+%' then 'phone' when k ~ '^[0-9]{11}$|^[0-9]{14}$' then 'cpf' else 'random' end
$$;

create table if not exists public.pix_keys (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('cpf', 'phone', 'email', 'random')),
  pix_key text not null check (char_length(pix_key) between 1 and 77),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.pix_keys enable row level security;   -- sem políticas: só as funções abaixo leem/gravam
revoke all on public.pix_keys from anon, authenticated;

-- a chave única antiga vira uma linha no tipo correspondente
insert into public.pix_keys (user_id, kind, pix_key)
select id, public._pix_kind(pix_key), pix_key from public.profiles where pix_key is not null
on conflict do nothing;

create or replace function public.set_pix_key(p_kind text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); k text := nullif(btrim(coalesce(p_key, '')), '');
begin
  if p_kind not in ('cpf', 'phone', 'email', 'random') then raise exception 'INVALID:pix'; end if;
  if k is null then delete from pix_keys where user_id = u and kind = p_kind; return; end if;
  if char_length(k) > 77 then raise exception 'INVALID:pix'; end if;
  insert into pix_keys (user_id, kind, pix_key) values (u, p_kind, k)
  on conflict (user_id, kind) do update set pix_key = excluded.pix_key, updated_at = now();
end $$;

create or replace function public.my_pix_keys() returns table(kind text, pix_key text)
language sql stable security definer set search_path = public as $$
  select kind, pix_key from pix_keys where user_id = public._uid();
$$;

-- chaves de todos os membros do grupo (só quem é membro vê). Convidado: a chave digitada no grupo.
-- Membro com conta e sem chave no perfil: vale a chave que alguém digitou para ele no grupo.
create or replace function public.group_pix_keys(p_group uuid) returns table(member_id uuid, kind text, pix_key text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_member(p_group);
  return query
    select gm.id, pk.kind, pk.pix_key from group_members gm join pix_keys pk on pk.user_id = gm.user_id
     where gm.group_id = p_group
    union all
    select gm.id, public._pix_kind(gm.pix_key), gm.pix_key from group_members gm
     where gm.group_id = p_group and gm.pix_key is not null
       and (gm.user_id is null or not exists (select 1 from pix_keys pk where pk.user_id = gm.user_id));
end $$;

revoke all on function public.set_pix_key(text, text), public.my_pix_keys(), public.group_pix_keys(uuid) from public, anon;
grant execute on function public.set_pix_key(text, text), public.my_pix_keys(), public.group_pix_keys(uuid) to authenticated;

-- ===== 0018_recorrentes.sql =====
-- Despesas recorrentes (premium). Ficha ("modelo") + geração preguiçosa: quando alguém abre o grupo,
-- o app chama run_recurring e o servidor cria as ocorrências que já venceram, cada uma na sua data.
-- Como o saldo só conta despesas com data <= hoje, criar com atraso dá o mesmo resultado de criar no dia.
-- Só na moeda base do grupo (cotação fixa em moeda estrangeira geraria valor desatualizado).

create table public.recurring_expenses (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups(id) on delete cascade,
  created_by   uuid not null references public.profiles(id) on delete cascade,
  paid_by      uuid not null references public.group_members(id),
  description  text not null check (char_length(description) between 1 and 200),
  amount_minor bigint not null check (amount_minor > 0),
  category_id  uuid references public.categories(id) on delete set null,
  notes        text not null default '',
  weights      jsonb not null,                       -- [{member_id, weight}] na ordem dos membros
  frequency    text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  start_date   date not null,
  end_date     date,
  done         int not null default 0,               -- ocorrências já geradas
  active       boolean not null default true,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index recurring_group on public.recurring_expenses(group_id) where deleted_at is null;
alter table public.recurring_expenses enable row level security;
create policy recurring_select on public.recurring_expenses for select to authenticated using (public.is_member(group_id));
grant select on public.recurring_expenses to authenticated;

alter table public.expenses add column recurring_id uuid references public.recurring_expenses(id) on delete set null;

-- Reparte total pelos pesos (maior resto; empate: quem vem primeiro). Mesma regra do app (core/apportion).
create or replace function public._apportion(p_total bigint, p_w bigint[]) returns bigint[]
language plpgsql immutable as $$
declare s numeric; n int := coalesce(array_length(p_w, 1), 0); res bigint[]; i int; left_ bigint; r record;
begin
  select coalesce(sum(x), 0) into s from unnest(p_w) x;
  if n = 0 or s <= 0 then raise exception 'INVALID:weights' using errcode = 'P0001'; end if;
  res := array_fill(0::bigint, array[n]);
  for i in 1..n loop res[i] := floor(p_total::numeric * p_w[i] / s); end loop;
  left_ := p_total - (select sum(x) from unnest(res) x);
  for r in select g as idx from generate_series(1, n) g where p_w[g] > 0
           order by (p_total::numeric * p_w[g] / s) - floor(p_total::numeric * p_w[g] / s) desc, g loop
    exit when left_ <= 0;
    res[r.idx] := res[r.idx] + 1; left_ := left_ - 1;
  end loop;
  return res;
end $$;

-- data da n-ésima ocorrência (n começa em 0), sempre a partir da data inicial (não "escorrega" em meses curtos)
create or replace function public._recurring_date(p_start date, p_freq text, p_n int) returns date
language sql immutable as $$
  select case p_freq
    when 'weekly' then p_start + 7 * p_n
    when 'monthly' then (p_start + make_interval(months => p_n))::date
    else (p_start + make_interval(years => p_n))::date end
$$;

create or replace function public.create_recurring(
  p_group uuid, p_paid_by uuid, p_description text, p_amount_minor bigint, p_category uuid, p_notes text,
  p_weights jsonb, p_frequency text, p_start date, p_end date
) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); id_ uuid; n int;
begin
  perform public._require_member(p_group);
  if not public.is_premium(u) then raise exception 'PREMIUM_REQUIRED:recurring' using errcode = 'P0001'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'INVALID:amount' using errcode = 'P0001'; end if;
  if p_frequency not in ('weekly', 'monthly', 'yearly') then raise exception 'INVALID:frequency' using errcode = 'P0001'; end if;
  if p_description is null or char_length(btrim(p_description)) not between 1 and 200 then raise exception 'INVALID:description' using errcode = 'P0001'; end if;
  perform public._check_date(p_start);
  if p_end is not null and p_end < p_start then raise exception 'INVALID:date' using errcode = 'P0001'; end if;
  if not exists (select 1 from group_members where id = p_paid_by and group_id = p_group) then raise exception 'INVALID:paid_by' using errcode = 'P0001'; end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and group_id = p_group) then raise exception 'INVALID:category' using errcode = 'P0001'; end if;
  if p_weights is null or jsonb_typeof(p_weights) <> 'array' or jsonb_array_length(p_weights) = 0
     or exists (select 1 from jsonb_array_elements(p_weights) w
                 where (w->>'weight')::bigint < 0
                    or not exists (select 1 from group_members m where m.id = (w->>'member_id')::uuid and m.group_id = p_group))
     or (select count(distinct w->>'member_id') from jsonb_array_elements(p_weights) w) <> jsonb_array_length(p_weights)
     or (select coalesce(sum((w->>'weight')::bigint), 0) from jsonb_array_elements(p_weights) w) <= 0 then
    raise exception 'INVALID:weights' using errcode = 'P0001';
  end if;
  select count(*) into n from recurring_expenses where group_id = p_group and deleted_at is null;
  if n >= 30 then raise exception 'INVALID:too_many' using errcode = 'P0001'; end if;
  insert into recurring_expenses(group_id, created_by, paid_by, description, amount_minor, category_id, notes, weights, frequency, start_date, end_date)
  values (p_group, u, p_paid_by, btrim(p_description), p_amount_minor, p_category, coalesce(p_notes, ''), p_weights, p_frequency, p_start, p_end)
  returning id into id_;
  perform public.run_recurring(p_group);
  return id_;
end $$;

-- Cria as ocorrências vencidas. Idempotente (travas por linha); no máximo 60 por modelo a cada chamada.
-- Só gera enquanto quem criou o modelo for premium; se o premium acabar, pausa e retoma (com atraso) ao renovar.
create or replace function public.run_recurring(p_group uuid) returns int
language plpgsql security definer set search_path = public as $$
declare tz text; today date; base text; r recurring_expenses; made int := 0; k int; d date;
        ids uuid[]; ws bigint[]; shares bigint[]; eid uuid; i int;
begin
  perform public._require_member(p_group);
  select timezone into tz from profiles where id = public._uid();
  today := (now() at time zone coalesce(tz, 'UTC'))::date;
  select base_currency into base from groups where id = p_group;
  for r in select * from recurring_expenses where group_id = p_group and active and deleted_at is null order by created_at for update loop
    continue when not public.is_premium(r.created_by);
    k := 0;
    loop
      exit when k >= 60;
      d := public._recurring_date(r.start_date, r.frequency, r.done);
      exit when d > today;
      if r.end_date is not null and d > r.end_date then
        update recurring_expenses set active = false where id = r.id; exit;
      end if;
      select array_agg(m order by ord) into ids from (select (w->>'member_id')::uuid as m, ord from jsonb_array_elements(r.weights) with ordinality as t(w, ord)) q;
      select array_agg((w->>'weight')::bigint order by ord) into ws from jsonb_array_elements(r.weights) with ordinality as t(w, ord);
      shares := public._apportion(r.amount_minor, ws);
      insert into expenses(group_id, created_by, paid_by, description, amount_minor, currency, rate, amount_base_minor,
                           spent_on, category_id, notes, recurring_id)
      values (r.group_id, r.created_by, r.paid_by, r.description, r.amount_minor, base, 1, r.amount_minor, d, r.category_id, r.notes, r.id)
      returning id into eid;
      for i in 1..array_length(ids, 1) loop
        if shares[i] > 0 then insert into expense_shares(expense_id, member_id, share_base_minor) values (eid, ids[i], shares[i]); end if;
      end loop;
      r.done := r.done + 1; k := k + 1; made := made + 1;
      update recurring_expenses set done = r.done where id = r.id;
    end loop;
  end loop;
  return made;
end $$;

create or replace function public.set_recurring_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from recurring_expenses where id = p_id and deleted_at is null;
  if g is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(g);
  update recurring_expenses set active = p_active where id = p_id;
end $$;

-- Exclui o modelo; as despesas já geradas continuam no grupo.
create or replace function public.delete_recurring(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from recurring_expenses where id = p_id and deleted_at is null;
  if g is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._require_member(g);
  update recurring_expenses set deleted_at = now(), active = false where id = p_id;
end $$;

revoke all on function public.create_recurring(uuid, uuid, text, bigint, uuid, text, jsonb, text, date, date), public.run_recurring(uuid),
  public.set_recurring_active(uuid, boolean), public.delete_recurring(uuid) from public, anon;
grant execute on function public.create_recurring(uuid, uuid, text, bigint, uuid, text, jsonb, text, date, date), public.run_recurring(uuid),
  public.set_recurring_active(uuid, boolean), public.delete_recurring(uuid) to authenticated;
revoke all on function public._apportion(bigint, bigint[]), public._recurring_date(date, text, int) from public, anon, authenticated;
