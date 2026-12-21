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
