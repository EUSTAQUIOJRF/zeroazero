\set ON_ERROR_STOP on
select t.logout();
select t.login('00000000-0000-0000-0000-00000000000a');
do $body$
declare g uuid; gid uuid;
begin
  perform set_pix_key('cpf', '12345678909');
  perform set_pix_key('email', 'ana@pix.com');
  perform set_pix_key('phone', '+5565999998888');
  perform t.eq('três chaves guardadas', (select count(*) from my_pix_keys())::int, 3);
  perform t.eq('cada tipo mantém a sua', (select pix_key from my_pix_keys() where kind = 'email'), 'ana@pix.com');
  perform set_pix_key('email', '  nova@pix.com ');
  perform t.eq('trocar um tipo não mexe nos outros', (select pix_key from my_pix_keys() where kind = 'cpf'), '12345678909');
  perform t.eq('o tipo trocado atualiza', (select pix_key from my_pix_keys() where kind = 'email'), 'nova@pix.com');
  perform t.fails('tipo inválido', $q$select set_pix_key('foo', 'x')$q$, 'INVALID:pix');
  perform t.fails('chave longa', format($f$select set_pix_key('random', %L)$f$, repeat('x', 78)), 'INVALID:pix');
  g := create_group('Pix2', 'BRL', 'Ana');
  perform set_config('t.g97', g::text, false);
  perform set_config('t.code97', create_invite(g), false);
  perform add_guest_member(g, 'Gui');
  select id into gid from group_members where group_id = g and user_id is null;
  perform set_guest_pix(gid, 'gui@pix.com');
  perform set_config('t.gid97', gid::text, false);
end $body$;
select t.login('00000000-0000-0000-0000-00000000000b');
do $body$
declare g uuid := current_setting('t.g97')::uuid;
begin
  perform join_group(current_setting('t.code97'), 'Bia');
  perform t.eq('Bia vê as 3 chaves da Ana + a do convidado', (select count(*) from group_pix_keys(g))::int, 4);
  perform t.eq('convidado aparece com o tipo certo', (select kind from group_pix_keys(g) where member_id = current_setting('t.gid97')::uuid), 'email');
  perform t.eq('Bia não tem chave ainda', (select count(*) from my_pix_keys())::int, 0);
end $body$;
select t.login('00000000-0000-0000-0000-00000000000c');
do $body$ begin
  perform t.fails('estranho não vê', format($f$select * from group_pix_keys(%L)$f$, current_setting('t.g97')), 'NOT_MEMBER');
end $body$;
select t.login('00000000-0000-0000-0000-00000000000a');
do $body$ begin
  perform set_pix_key('cpf', '');
  perform t.eq('apagar remove só aquele tipo', (select count(*) from my_pix_keys())::int, 2);
end $body$;
select t.fails('app não lê a tabela direto', $q$select * from pix_keys$q$, 'permission denied');
select t.logout();
