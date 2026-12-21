\set ON_ERROR_STOP on
select t.logout();
do $body$ begin
  perform t.eq('apportion 100 por 1,1,1', public._apportion(100, array[1,1,1]::bigint[]), array[34,33,33]::bigint[]);
  perform t.eq('apportion 100 por 1,2', public._apportion(100, array[1,2]::bigint[]), array[33,67]::bigint[]);
  perform t.eq('apportion com peso zero', public._apportion(101, array[0,1,1]::bigint[]), array[0,51,50]::bigint[]);
  perform t.eq('mensal 31/01 -> 28/02 (ano não bissexto)', public._recurring_date(date '2027-01-31', 'monthly', 1), date '2027-02-28');
  perform t.eq('mensal 31/01 -> 31/03 sem escorregar', public._recurring_date(date '2027-01-31', 'monthly', 2), date '2027-03-31');

end $body$;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000c1','r1@x'),('00000000-0000-0000-0000-0000000000c2','r2@x'),('00000000-0000-0000-0000-0000000000c3','r3@x');
select t.login('00000000-0000-0000-0000-0000000000c1');
select t.logout();
update entitlements set plan='premium', source='teste' where user_id='00000000-0000-0000-0000-0000000000c1';
select t.login('00000000-0000-0000-0000-0000000000c1');
do $body$
declare g uuid; me uuid; guest uuid; w jsonb; rid uuid; made int; due int; k int := 0;
begin
  g := create_group('Rec', 'BRL', 'Rui');
  select id into me from group_members where group_id = g and user_id = '00000000-0000-0000-0000-0000000000c1';
  guest := add_guest_member(g, 'Gui');
  w := jsonb_build_array(jsonb_build_object('member_id', me, 'weight', 1), jsonb_build_object('member_id', guest, 'weight', 1));
  perform set_config('t.g98', g::text, false); perform set_config('t.me98', me::text, false);

  -- mensal começando há ~70 dias: o 1º vencimento já passou
  rid := create_recurring(g, me, 'Aluguel', 100001, null, '', w, 'monthly', current_date - 70, null);
  due := 0; while ((current_date - 70) + make_interval(months => due))::date <= current_date loop due := due + 1; end loop;
  perform t.eq('gerou os vencidos ao criar', (select count(*) from expenses where recurring_id = rid)::int, due);
  perform t.eq('datas certas', (select min(spent_on) from expenses where recurring_id = rid), current_date - 70);
  perform t.eq('partes somam o total', (select count(*) from expenses e where recurring_id = rid and (select sum(share_base_minor) from expense_shares where expense_id = e.id) <> e.amount_base_minor)::int, 0);
  perform t.eq('centavo sobrante vai ao 1º membro', (select share_base_minor from expense_shares s join expenses e on e.id = s.expense_id where e.recurring_id = rid and s.member_id = me limit 1), 50001::bigint);
  perform t.eq('rodar de novo não duplica', run_recurring(g), 0);
  perform t.eq('contador', (select done from recurring_expenses where id = rid), due);
  perform t.eq('limite diário não é consumido', coalesce((select count from usage_daily where user_id = '00000000-0000-0000-0000-0000000000c1' and day = current_date), 0), 0);

  -- semanal com data final: para sozinho
  rid := create_recurring(g, me, 'Faxina', 5000, null, '', w, 'weekly', current_date - 21, current_date - 8);
  perform t.eq('semanal respeita data final', (select count(*) from expenses where recurring_id = rid)::int, 2);
  perform t.eq('modelo desativado ao passar da data final', (select active from recurring_expenses where id = rid), false);

  -- pausar
  rid := create_recurring(g, me, 'Internet', 9900, null, '', w, 'monthly', current_date + 5, null);
  perform t.eq('futuro não gera', (select count(*) from expenses where recurring_id = rid)::int, 0);
  perform set_recurring_active(rid, false);
  perform t.eq('pausado', (select active from recurring_expenses where id = rid), false);
  perform delete_recurring(rid);
  perform t.fails('excluído some', format($f$select delete_recurring(%L)$f$, rid), 'NOT_FOUND');

  perform t.fails('peso inválido', format($f$select create_recurring(%L,%L,'x',100,null,'',%L::jsonb,'monthly',current_date,null)$f$, g, me, '[{"member_id":"00000000-0000-0000-0000-000000000000","weight":1}]'), 'INVALID:weights');
  perform t.fails('frequência inválida', format($f$select create_recurring(%L,%L,'x',100,null,'',%L::jsonb,'daily',current_date,null)$f$, g, me, w::text), 'INVALID:frequency');
end $body$;

-- quem não é premium não cria; estranho não roda
select t.login('00000000-0000-0000-0000-0000000000c2');
do $body$ begin
  perform t.fails('estranho não roda', format($f$select run_recurring(%L)$f$, current_setting('t.g98')), 'NOT_MEMBER');
  perform t.fails('estranho não cria', format($f$select create_recurring(%L,%L,'x',100,null,'','[]'::jsonb,'monthly',current_date,null)$f$, current_setting('t.g98'), current_setting('t.me98')), 'NOT_MEMBER');
end $body$;

-- premium acabou: pausa a geração; quando volta, recupera com as datas originais
select t.logout();
update entitlements set plan='free' where user_id='00000000-0000-0000-0000-0000000000c1';
update recurring_expenses set start_date = start_date - 62 where description = 'Aluguel' and deleted_at is null;
select t.login('00000000-0000-0000-0000-0000000000c1');
do $body$
declare g uuid := current_setting('t.g98')::uuid; me uuid := current_setting('t.me98')::uuid; w jsonb;
begin
  w := jsonb_build_array(jsonb_build_object('member_id', me, 'weight', 1));
  perform t.fails('grátis não cria recorrente', format($f$select create_recurring(%L,%L,'x',100,null,'',%L::jsonb,'monthly',current_date,null)$f$, g, me, w::text), 'PREMIUM_REQUIRED:recurring');
  perform t.eq('sem premium, nada é gerado', run_recurring(g), 0);
end $body$;
select t.logout();
update entitlements set plan='premium' where user_id='00000000-0000-0000-0000-0000000000c1';
select t.login('00000000-0000-0000-0000-0000000000c1');
do $body$ declare g uuid := current_setting('t.g98')::uuid; begin
  perform t.eq('premium de volta: recupera as atrasadas', run_recurring(g) >= 1, true);
  perform t.eq('sem duplicar', run_recurring(g), 0);
end $body$;
select t.logout();
