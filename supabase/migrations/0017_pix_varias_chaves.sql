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
