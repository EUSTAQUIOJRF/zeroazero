import { normalizePixKey, pixKeyType, pixPayload, simplifyDebts, type PixKeyType, buildGroupCsv, recurringDate, type RecurringFrequency } from '@zeroazero/core';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { ExpenseForm, type ExpenseDraft, type FormInitial } from '@/components/ExpenseForm';
import { CurrencyPicker } from '@/components/CurrencyPicker';
import { Field } from '@/components/Field';
import { Dropdown, type DropdownOption } from '@/components/Dropdown';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import { ZeroLogo } from '@/components/ZeroLogo';
import { deliverBackup, deliverCsv } from '@/lib/backup';
import { categoryUi } from '@/lib/categories';
import { inviteLink, prettyCode } from '@/lib/invite';
import { fmt, formatDate, monthLabel, todayLocal } from '@/lib/money';
import { useLang } from '@/lib/lang';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { getLang, t, type Key } from '@/lib/i18n';
import { useTheme, useUi } from '@/lib/theme';

type Member = { id: string; display_name: string; user_id: string | null; role: string };
type Share_ = { member_id: string; share_base_minor: number };
type Expense = {
  id: string; description: string; amount_minor: number; amount_base_minor: number;
  paid_by: string; spent_on: string; created_at: string; category_id: string | null; notes: string; version: number;
  currency: string; rate: number; series_id: string | null; series_index: number | null; series_total: number | null;
  expense_shares: Share_[]; recurring_id: string | null;
};
type Recurring = { id: string; description: string; amount_minor: number; frequency: RecurringFrequency; start_date: string; end_date: string | null; done: number; active: boolean };
type Category = { id: string; name: string; emoji: string | null };
type Settlement = { id: string; from_member: string; to_member: string; amount_base_minor: number; settled_on: string; created_at: string };
type Balance = { member_id: string; net_minor: number };
type Tab = 'expenses' | 'balances' | 'members' | 'activity';
type Act = { id: string; actor: string | null; kind: string; created_at: string; data: { description?: string; amount_base_minor?: number; series_total?: number | null; from?: string; to?: string } };

function errorKey(message: string): Key {
  if (message.startsWith('DAILY_LIMIT')) return 'errLimit';
  if (message.startsWith('PREMIUM_REQUIRED')) return 'errPremium';
  if (message.startsWith('FORBIDDEN')) return 'errForbidden';
  if (message.startsWith('INVALID')) return 'errInvalid';
  if (message.startsWith('NOT_FOUND')) return 'errNotFound';
  if (message.startsWith('CONFLICT')) return 'errConflict';
  return 'errGeneric';
}

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  /** Volta para a lista de grupos mesmo quando não há tela anterior (ex.: depois de entrar por código). */
  const goHome = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const s = useUi();
  useLang();
  const { c } = useTheme();

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('BRL');
  const [members, setMembers] = useState<Member[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('expenses');
  const [query, setQuery] = useState('');
  const [guest, setGuest] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [settling, setSettling] = useState(false);
  const [pixKeys, setPixKeys] = useState<Record<string, string>>({});
  const [recurring, setRecurring] = useState<Recurring[]>([]);
  const [delAsk, setDelAsk] = useState<string | null>(null);
  const [pixOpen, setPixOpen] = useState<number | null>(null);
  const [pixMulti, setPixMulti] = useState<Record<string, { kind: PixKeyType; key: string }[]>>({});
  const [pixChoice, setPixChoice] = useState<Record<number, PixKeyType>>({});
  const [copied, setCopied] = useState('');
  const [acts, setActs] = useState<Act[] | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; label: string } | null>(null);
  const [guestPix, setGuestPix] = useState<{ id: string; type: PixKeyType; text: string; msg: string } | null>(null);
  const [backupMsg, setBackupMsg] = useState('');
  const [undoId, setUndoId] = useState<string | null>(null);
  const [catEdit, setCatEdit] = useState<{ id: string | null; name: string; emoji: string } | null>(null);
  const [catFilter, setCatFilter] = useState<string | null>(null); // id da categoria, 'none' = sem categoria
  const [period, setPeriod] = useState<string>(todayLocal().slice(0, 7)); // 'all' ou 'AAAA-MM' (padrão: mês atual)
  const [view, setView] = useState<'open' | 'settled'>('open');
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [curEdit, setCurEdit] = useState<string | null>(null);
  const [delGroup, setDelGroup] = useState(false);
  const [notice, setNotice] = useState('');
  const [statsPeriod, setStatsPeriod] = useState<string>(todayLocal().slice(0, 7));
  const [groupBy, setGroupBy] = useState<'list' | 'month' | 'segment'>('month');
  const [catDel, setCatDel] = useState<string | null>(null);
  // telas de despesa
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [detail, setDetail] = useState<Expense | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [usage, setUsage] = useState<{ plan: string; used_today: number; daily_limit: number | null } | null>(null);

  const load = useCallback(async () => {
    const [g, m, e, b, cats, us, st] = await Promise.all([
      supabase.from('groups').select('name,base_currency').eq('id', id).single(),
      supabase.from('group_members').select('id,display_name,user_id,role').eq('group_id', id).order('seq'),
      supabase.from('expenses')
        .select('id,description,amount_minor,amount_base_minor,paid_by,spent_on,created_at,category_id,notes,version,currency,rate,series_id,series_index,series_total,recurring_id,expense_shares(member_id,share_base_minor)')
        .eq('group_id', id).is('deleted_at', null).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.rpc('get_balances', { p_group: id }),
      supabase.from('categories').select('id,name,emoji').eq('group_id', id),
      supabase.rpc('my_usage'),
      supabase.from('settlements').select('id,from_member,to_member,amount_base_minor,settled_on,created_at').eq('group_id', id).is('deleted_at', null).order('settled_on', { ascending: false }).order('created_at', { ascending: false }),
    ]);
    supabase.rpc('group_pix', { p_group: id }).then(({ data }) => {
      const map: Record<string, string> = {};
      for (const r of (Array.isArray(data) ? data : []) as { member_id: string; pix_key: string }[]) map[r.member_id] = r.pix_key;
      setPixKeys(map);
    });
    supabase.from('recurring_expenses').select('id,description,amount_minor,frequency,start_date,end_date,done,active').eq('group_id', id).is('deleted_at', null).order('created_at').then(({ data }) => setRecurring((data as Recurring[] | null) ?? []));
    supabase.rpc('group_pix_keys', { p_group: id }).then(({ data }) => {
      const order: PixKeyType[] = ['cpf', 'phone', 'email', 'random'];
      const map: Record<string, { kind: PixKeyType; key: string }[]> = {};
      for (const r of (Array.isArray(data) ? data : []) as { member_id: string; kind: PixKeyType; pix_key: string }[]) (map[r.member_id] ??= []).push({ kind: r.kind, key: r.pix_key });
      for (const k of Object.keys(map)) map[k]!.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
      setPixMulti(map);
    });
    if (g.error || m.error || e.error || b.error || cats.error || st.error) { setError(t('errGeneric')); return; }
    setName(g.data.name); setCurrency(g.data.base_currency);
    setMembers(m.data ?? []); setExpenses((e.data as unknown as Expense[]) ?? []); setBalances(b.data ?? []);
    setSettlements((st.data as unknown as Settlement[]) ?? []);
    if (us.data) setUsage(us.data);
    const order = ['groceries', 'home', 'transport', 'food', 'leisure', 'health', 'travel', 'other'];
    setCategories((cats.data ?? []).slice().sort((x, y) => (order.indexOf(x.name) + 99) % 99 - (order.indexOf(y.name) + 99) % 99));
    setDetail((cur) => (cur ? ((e.data as unknown as Expense[]) ?? []).find((x) => x.id === cur.id) ?? null : null));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const me = members.find((x) => x.user_id === session?.user.id);
  const nameOf = (mid: string) => (mid === me?.id ? t('you') : members.find((x) => x.id === mid)?.display_name ?? '?');
  const net = Object.fromEntries(balances.map((b) => [b.member_id, Number(b.net_minor)]));
  const debts = simplifyDebts(net, usage?.plan === 'premium');
  const savedByPremium = usage?.plan === 'premium' ? 0 : debts.length - simplifyDebts(net, true).length;
  const myNet = me ? net[me.id] ?? 0 : 0;

  async function openForm() {
    setError('');
    setAdding(true);
    const { data } = await supabase.rpc('my_usage');
    if (data) setUsage(data);
  }

  async function submitExpense(d: ExpenseDraft): Promise<string> {
    if (d.repeat && !editing) {
      const row = d.rows[0]!;
      const { error: re } = await supabase.rpc('create_recurring', {
        p_group: id, p_paid_by: d.paidBy, p_description: d.description, p_amount_minor: row.amount_minor, p_category: d.categoryId,
        p_notes: d.notes, p_weights: row.shares.map((x) => ({ member_id: x.member_id, weight: x.share_base_minor })),
        p_frequency: d.repeat, p_start: row.spent_on, p_end: null,
      });
      if (re) return t(errorKey(re.message));
      setAdding(false); setTab('expenses'); load();
      return '';
    }
    const { error: e } = editing
      ? await supabase.rpc('update_expense', {
          p_id: editing.id, p_expected_version: editing.version, p_paid_by: d.paidBy, p_description: d.description,
          p_currency: d.currency, p_rate: d.rate, p_category: d.categoryId, p_notes: d.notes, p_row: d.rows[0],
        })
      : await supabase.rpc('create_expense', {
          p_group: id, p_paid_by: d.paidBy, p_description: d.description, p_currency: d.currency, p_rate: d.rate,
          p_category: d.categoryId, p_notes: d.notes, p_rows: d.rows,
        });
    if (e) {
      if (e.message.startsWith('CONFLICT')) { setEditing(null); load(); }
      return t(errorKey(e.message));
    }
    setAdding(false); setEditing(null); setTab('expenses'); load();
    return '';
  }

  useEffect(() => {
    if (tab !== 'activity') return;
    supabase.from('activity').select('id, actor, kind, created_at, data').eq('group_id', id).order('created_at', { ascending: false }).limit(100)
      .then(({ data }) => setActs((data ?? []) as Act[]));
  }, [tab, id, expenses.length]);

  async function removeExpense(eid: string) {
    const { error: e } = await supabase.rpc('delete_expense', { p_id: eid });
    setConfirmDel(false); setDetail(null);
    if (e) setError(t(errorKey(e.message))); else { offerUndo([eid], t('expenseDeleted')); load(); }
  }

  const [undoTimer, setUndoTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  function offerUndo(ids: string[], label: string) {
    if (undoTimer) clearTimeout(undoTimer);
    setUndo({ ids, label });
    setUndoTimer(setTimeout(() => setUndo(null), 8000));
  }
  async function doUndo() {
    if (!undo) return;
    const { ids } = undo;
    setUndo(null);
    const { error: e } = await supabase.rpc('restore_expenses', { p_ids: ids });
    if (e) setError(t(errorKey(e.message))); else load();
  }

  async function removeSeries(seriesId: string) {
    const ids = expenses.filter((x) => x.series_id === seriesId).map((x) => x.id);
    setConfirmDel(false); setDetail(null);
    const done: string[] = [];
    for (const eid of ids) {
      const { error: e } = await supabase.rpc('delete_expense', { p_id: eid });
      if (e) { setError(t(errorKey(e.message))); break; }
      done.push(eid);
    }
    if (done.length) offerUndo(done, done.length > 1 ? t('expensesDeleted') : t('expenseDeleted'));
    load();
  }

  async function addGuest() {
    const { error: e } = await supabase.rpc('add_guest_member', { p_group: id, p_name: guest.trim() });
    if (e) { setError(t(errorKey(e.message))); return; }
    setGuest(''); load();
  }

  async function makeInvite() {
    setError('');
    const { data, error: e } = await supabase.rpc('create_invite', { p_group: id });
    if (e) { setError(t(errorKey(e.message))); return; }
    setInviteCode(data);
  }

  async function saveGuestPix(remove = false) {
    if (!guestPix) return;
    let key = '';
    if (!remove) {
      const n = normalizePixKey(guestPix.type, guestPix.text);
      if (!n) { setGuestPix({ ...guestPix, msg: t('pixInvalid') }); return; }
      key = n;
    }
    const { error: e } = await supabase.rpc('set_guest_pix', { p_member: guestPix.id, p_key: key });
    if (e) { setGuestPix({ ...guestPix, msg: t(errorKey(e.message)) }); return; }
    setGuestPix(null); load();
  }

  async function copy(kind: string, text: string) {
    await Clipboard.setStringAsync(text);
    setCopied(kind); setTimeout(() => setCopied(''), 2000);
  }

  async function exportBackup() {
    setBackupMsg('');
    if (usage?.plan !== 'premium') { setBackupMsg(t('backupPremium')); return; }
    await deliverBackup(`0a0-${name.replace(/[^A-Za-z0-9]+/g, '-')}-${todayLocal()}.json`, {
      app: '0a0', version: 1, exported_at: new Date().toISOString(),
      group: { id, name, base_currency: currency },
      members, categories, expenses, settlements,
    });
    setBackupMsg(t('backupDone'));
  }

  async function exportCsv() {
    setBackupMsg('');
    if (usage?.plan !== 'premium') { setBackupMsg(t('csvPremium')); return; }
    if (expenses.length === 0 && settlements.length === 0) { setBackupMsg(t('csvEmpty')); return; }
    const csv = buildGroupCsv({
      lang: getLang() === 'pt-BR' ? 'pt-BR' : 'en', baseCurrency: currency,
      members: members.map((m) => ({ id: m.id, name: m.display_name })),
      categories: categories.map((c) => ({ id: c.id, name: c.name })),
      expenses: expenses.map((e) => ({
        description: e.description, spent_on: e.spent_on, paid_by: e.paid_by, category_id: e.category_id, notes: e.notes,
        amount_minor: e.amount_minor, amount_base_minor: e.amount_base_minor, currency: e.currency,
        series_index: e.series_index, series_total: e.series_total, recurring_id: e.recurring_id,
        shares: e.expense_shares,
      })),
      settlements: settlements.map((x) => ({ settled_on: x.settled_on, from_member: x.from_member, to_member: x.to_member, amount_base_minor: x.amount_base_minor })),
    });
    await deliverCsv(`0a0-${name.replace(/[^A-Za-z0-9]+/g, '-')}-${todayLocal()}.csv`, csv);
    setBackupMsg(t('csvDone'));
  }

  async function toggleRecurring(r: Recurring) {
    const { error: e } = await supabase.rpc('set_recurring_active', { p_id: r.id, p_active: !r.active });
    if (e) setError(t(errorKey(e.message))); else load();
  }
  async function deleteRecurring(r: Recurring) {
    if (delAsk !== r.id) { setDelAsk(r.id); return; }
    setDelAsk(null);
    const { error: e } = await supabase.rpc('delete_recurring', { p_id: r.id });
    if (e) setError(t(errorKey(e.message))); else load();
  }

  async function shareCodeOnly() {
    try { await Share.share({ message: `${t('inviteMsgCode')} ${prettyCode(inviteCode)}` }); } catch { /* cancelou */ }
  }
  async function shareInvite() {
    try { await Share.share({ message: `${t('inviteMsg')} ${prettyCode(inviteCode)}\n${t('inviteLinkMsg')} ${inviteLink(inviteCode)}` }); } catch { /* cancelou */ }
  }

  async function settle(from: string, to: string, amountMinor: number) {
    if (settling) return;
    setSettling(true); setError('');
    const { error: e } = await supabase.rpc('create_settlement', {
      p_group: id, p_from: from, p_to: to, p_amount_minor: amountMinor,
      p_currency: currency, p_rate: 1, p_amount_base_minor: amountMinor, p_settled_on: todayLocal(),
    });
    if (e) setError(t(errorKey(e.message))); else await load();
    setSettling(false);
  }

  async function undoSettlement(sid: string) {
    setUndoId(null);
    const { error: e } = await supabase.rpc('delete_settlement', { p_id: sid });
    if (e) setError(t(errorKey(e.message))); else load();
  }

  function catError(message: string): string {
    if (message.startsWith('INVALID:duplicate')) return t('errCatDup');
    if (message.startsWith('INVALID:name')) return t('errCatName');
    return t(errorKey(message));
  }

  /** Cria (ou renomeia, com `cid`) uma categoria. Devolve o id ou null. */
  async function saveCategory(name: string, cid: string | null, emoji: string | null): Promise<string | null> {
    const { data, error: e } = await supabase.rpc('save_category', { p_group: id, p_id: cid, p_name: name, p_emoji: emoji });
    if (e) { setError(catError(e.message)); return null; }
    await load();
    return data as string;
  }

  async function removeCategory(cid: string) {
    setCatDel(null);
    const { error: e } = await supabase.rpc('delete_category', { p_id: cid });
    if (e) setError(t(errorKey(e.message))); else load();
  }

  async function saveGroupName() {
    setError(''); setNotice('');
    if (!nameEdit || !nameEdit.trim()) { setError(t('errGroupName')); return; }
    const { error: e } = await supabase.rpc('rename_group', { p_group: id, p_name: nameEdit });
    if (e) { setError(t(errorKey(e.message))); return; }
    setNameEdit(null); setNotice(t('saved')); load();
  }

  async function saveGroupCurrency() {
    setError(''); setNotice('');
    const { error: e } = await supabase.rpc('set_group_currency', { p_group: id, p_currency: curEdit ?? '' });
    if (e) { setError(e.message.startsWith('INVALID:has_data') ? t('currencyLocked') : t(errorKey(e.message))); return; }
    setCurEdit(null); setNotice(t('saved')); load();
  }

  async function removeGroup() {
    setError('');
    const { error: e } = await supabase.rpc('delete_group', { p_group: id });
    if (e) { setError(t(errorKey(e.message))); return; }
    router.replace('/');
  }

  // ---------- nova despesa / editar ----------
  if (adding || editing) {
    const initial: FormInitial | undefined = editing ? {
      description: editing.description, notes: editing.notes ?? '', amountMinor: Number(editing.amount_minor),
      baseMinor: Number(editing.amount_base_minor), currency: editing.currency, rate: Number(editing.rate),
      paidBy: editing.paid_by, categoryId: editing.category_id, spentOn: editing.spent_on,
      shares: editing.expense_shares.map((x) => ({ member_id: x.member_id, share_base_minor: Number(x.share_base_minor) })),
    } : undefined;
    return (
      <ExpenseForm key={editing?.id ?? 'new'} title={editing ? t('editExpense') : t('newExpense')} members={members} me={me}
        currency={currency} categories={categories} initial={initial} premium={usage?.plan === 'premium'}
        usageNote={!editing && usage && usage.daily_limit !== null ? `${t('usageToday')}: ${usage.used_today} ${t('usageOf')} ${usage.daily_limit} ${t('usageFree')}` : undefined}
        onCreateCategory={(n, em) => saveCategory(n, null, em || null)} onSubmit={submitExpense} onCancel={() => { setAdding(false); setEditing(null); setError(''); }} />
    );
  }

  // ---------- detalhe da despesa ----------
  if (detail) {
    const cat = categoryUi(categories.find((x) => x.id === detail.category_id));
    const parts = members.map((m) => ({ m, v: Number(detail.expense_shares.find((x) => x.member_id === m.id)?.share_base_minor ?? 0) })).filter((x) => x.v > 0);
    return (
      <Screen dim={0.4}>
        <View style={s.between}>
          <Pressable onPress={() => { setDetail(null); setConfirmDel(false); }} hitSlop={12}><Ionicons name="arrow-back" size={24} color={c.text} /></Pressable>
          <Text style={s.cardTitle}>{t('details')}</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={s.row}>
          <View style={[s.tile, { width: 52, height: 52, borderRadius: 16 }]}><Text style={{ fontSize: 28 }}>{cat.emoji}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={s.h1}>{detail.description}</Text>
            {!!cat.label && <Text style={s.hint}>{cat.label}</Text>}
          </View>
        </View>
        <Text style={{ fontSize: 36, fontWeight: '800', color: c.text }}>{fmt(Number(detail.amount_minor), detail.currency)}</Text>
        {detail.currency !== currency && (
          <Text style={s.hint}>{`1 ${detail.currency} = ${Number(detail.rate)} ${currency} · ${fmt(Number(detail.amount_base_minor), currency)}`}</Text>
        )}
        {detail.series_total && detail.series_total > 1 && <Text style={s.hint}>{`${t('installmentOf')} ${detail.series_index}/${detail.series_total}`}</Text>}
        <Text style={s.hint}>{`${nameOf(detail.paid_by)} · ${t('paidOn')} ${formatDate(detail.spent_on)}`}</Text>
        {!!detail.notes && <Text style={s.text}>{detail.notes}</Text>}
        <Text style={s.h2}>{t('whoPays')}</Text>
        {parts.map(({ m, v }) => (
          <View key={m.id} style={[s.card, s.between]}>
            <Text style={s.text}>{m.id === me?.id ? t('you') : m.display_name}</Text>
            <Text style={s.cardTitle}>{fmt(v, currency)}</Text>
          </View>
        ))}
        {!!error && <Text style={s.error}>{error}</Text>}
        <Pressable style={s.button} onPress={() => { setError(''); setEditing(detail); }}><Text style={s.buttonText}>{t('edit')}</Text></Pressable>
        {!confirmDel ? (
          <Pressable onPress={() => setConfirmDel(true)}><Text style={[s.link, { color: c.neg }]}>{t('remove')}</Text></Pressable>
        ) : (
          <View style={[s.card, { borderColor: c.neg, gap: 10 }]}>
            <Text style={s.cardTitle}>{t('confirmDelete')}</Text>
            <View style={s.wrap}>
              <Pressable style={[s.pill, { borderColor: c.neg }]} onPress={() => removeExpense(detail.id)}>
                <Text style={[s.pillText, { color: c.neg }]}>{detail.series_id ? t('onlyThis') : t('yesDelete')}</Text>
              </Pressable>
              {!!detail.series_id && (
                <Pressable style={[s.pill, { borderColor: c.neg }]} onPress={() => removeSeries(detail.series_id as string)}>
                  <Text style={[s.pillText, { color: c.neg }]}>{t('allInstallments')}</Text>
                </Pressable>
              )}
              <Pill label={t('cancel')} onPress={() => setConfirmDel(false)} />
            </View>
          </View>
        )}
      </Screen>
    );
  }

  // ---------- grupo ----------
  const q = query.trim().toLowerCase();
  const qNum = q.replace(',', '.');
  // Ciclo de acerto: o último acerto depois do qual todo mundo ficou zerado. Tudo lançado até ali é "acertado".
  const cutoff = (() => {
    const sorted = settlements.slice().sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
    let last: Settlement | null = null;
    for (const st of sorted) {
      const net: Record<string, number> = {};
      const add = (m: string, v: number) => { net[m] = (net[m] ?? 0) + v; };
      for (const x of expenses) {
        if (x.created_at > st.created_at || x.spent_on > st.settled_on) continue;
        add(x.paid_by, Number(x.amount_base_minor));
        for (const sh of x.expense_shares) add(sh.member_id, -Number(sh.share_base_minor));
      }
      for (const y of sorted) {
        if (y.created_at > st.created_at) continue;
        add(y.from_member, Number(y.amount_base_minor)); add(y.to_member, -Number(y.amount_base_minor));
      }
      if (Object.values(net).every((v) => v === 0)) last = st;
    }
    return last;
  })();
  const isSettled = (x: Expense) => !!cutoff && x.created_at <= cutoff.created_at && x.spent_on <= cutoff.settled_on;
  const current = todayLocal().slice(0, 7);
  // Resumo (inclui despesas já acertadas): totais, quem pagou quanto e gasto por segmento no período escolhido
  const stats = (() => {
    const list = expenses.filter((x) => statsPeriod === 'all' || x.spent_on.slice(0, 7) === statsPeriod);
    const paid: Record<string, number> = {}; const share: Record<string, number> = {};
    const seg = new Map<string, { key: string; total: number; count: number }>();
    let total = 0;
    for (const x of list) {
      const v = Number(x.amount_base_minor);
      total += v; paid[x.paid_by] = (paid[x.paid_by] ?? 0) + v;
      for (const sh of x.expense_shares) share[sh.member_id] = (share[sh.member_id] ?? 0) + Number(sh.share_base_minor);
      const key = x.category_id ?? 'none';
      const cur = seg.get(key) ?? { key, total: 0, count: 0 };
      cur.total += v; cur.count += 1; seg.set(key, cur);
    }
    const segs = Array.from(seg.values()).sort((a, b) => b.total - a.total);
    return { count: list.length, total, paid, share, segs, max: segs[0]?.total ?? 0 };
  })();
  function periodOptions(list: string[], allLabel: string): DropdownOption[] {
    const past = list.filter((m) => m <= current);
    const future = list.filter((m) => m > current).sort();
    return [
      { value: 'all', label: allLabel },
      ...past.map((m) => ({ value: m, label: m === current ? `${t('thisMonth')} · ${monthLabel(m)}` : monthLabel(m) })),
      ...(future.length ? [{ value: '', label: t('futureMonths'), header: true }, ...future.map((m) => ({ value: m, label: monthLabel(m) }))] : []),
    ];
  }
  const statsMonths = Array.from(new Set([...expenses.map((x) => x.spent_on.slice(0, 7)), current])).sort().reverse();
  const viewExpenses = expenses.filter((x) => (view === 'settled') === isSettled(x));
  const months = Array.from(new Set([...viewExpenses.map((x) => x.spent_on.slice(0, 7)), ...(view === 'open' ? [current] : [])])).sort().reverse();
  const hiddenOpen = view === 'open' && period !== 'all' ? viewExpenses.filter((x) => x.spent_on.slice(0, 7) !== period).length : 0;
  const shown = viewExpenses.filter((x) => {
    if (period !== 'all' && x.spent_on.slice(0, 7) !== period) return false;
    if (catFilter === 'none' ? x.category_id !== null : catFilter !== null && x.category_id !== catFilter) return false;
    if (!q) return true;
    const amount = (Number(x.amount_minor) / 100).toFixed(2);
    return x.description.toLowerCase().includes(q) || (x.notes ?? '').toLowerCase().includes(q) || amount.includes(qNum);
  });
  type Section = { key: string; title: string; total: number; items: Expense[] };
  const sections: Section[] = (() => {
    if (groupBy === 'list') return [{ key: 'all', title: '', total: 0, items: shown }];
    const map = new Map<string, Section>();
    for (const x of shown) {
      let key: string; let title: string;
      if (groupBy === 'month') { key = x.spent_on.slice(0, 7); title = monthLabel(key); }
      else {
        const cat = categories.find((k) => k.id === x.category_id);
        key = x.category_id ?? 'none';
        const ui = categoryUi(cat);
        title = cat ? `${ui.emoji} ${ui.label}` : `🧾 ${t('noCategory')}`;
      }
      const sec = map.get(key) ?? { key, title, total: 0, items: [] };
      sec.total += Number(x.amount_base_minor); sec.items.push(x); map.set(key, sec);
    }
    const arr = Array.from(map.values());
    return groupBy === 'month' ? arr.sort((a, b) => (a.key < b.key ? 1 : -1)) : arr.sort((a, b) => b.total - a.total);
  })();
  const settled = expenses.length > 0 && debts.length === 0;

  function effect(x: Expense): { label: string; value: number; style: object } {
    if (!me) return { label: '', value: 0, style: s.text };
    const mine = x.expense_shares.find((sh) => sh.member_id === me.id)?.share_base_minor ?? 0;
    if (x.paid_by === me.id) return { label: t('lent'), value: Number(x.amount_base_minor) - Number(mine), style: s.pos };
    if (mine > 0) return { label: t('borrowed'), value: Number(mine), style: s.neg };
    return { label: t('notInvolved'), value: 0, style: s.hint };
  }

  const navItem = (key: Tab | 'groups', icon: keyof typeof Ionicons.glyphMap, label: string) => {
    const on = key === tab;
    return (
      <Pressable key={key} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6 }}
        onPress={() => (key === 'groups' ? goHome() : (setError(''), setTab(key)))}>
        <Ionicons name={icon} size={22} color={on ? c.accent : c.muted} />
        <Text style={{ fontSize: 11, fontWeight: on ? '800' : '600', color: on ? c.accent : c.muted }}>{label}</Text>
      </Pressable>
    );
  };
  const fab = (
    <View>
      {undo && (
        <View style={[s.between, { backgroundColor: c.text, marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 }]}>
          <Text style={{ color: c.bg, fontWeight: '600' }}>{undo.label}</Text>
          <Pressable hitSlop={10} onPress={doUndo}><Text style={{ color: c.accent, fontWeight: '800' }}>{t('undo')}</Text></Pressable>
        </View>
      )}
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border, paddingHorizontal: 8, paddingTop: 4 }}>
      {navItem('expenses', 'receipt-outline', t('expenses'))}
      {navItem('balances', 'pie-chart-outline', t('summary'))}
      <Pressable onPress={openForm} accessibilityLabel={t('newExpense')}
        style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', marginTop: -26, marginHorizontal: 6, borderWidth: 4, borderColor: c.bg }}>
        <Ionicons name="add" size={32} color={c.onAccent} />
      </Pressable>
      {navItem('members', 'settings-outline', t('settings'))}
      {navItem('groups', 'albums-outline', t('navGroups'))}
    </View>
    </View>
  );

  return (
    <Screen footer={fab} dim={0.4}>
      <View style={s.between}>
        <Pressable onPress={() => goHome()} hitSlop={12}><Ionicons name="arrow-back" size={24} color={c.text} /></Pressable>
        <View style={s.row}>
          <Pressable onPress={() => setTab('activity')} hitSlop={12} accessibilityLabel={t('activity')}><Ionicons name="time-outline" size={24} color={c.accent} /></Pressable>
          <Pressable onPress={() => setTab('members')} hitSlop={12}><Ionicons name="person-add-outline" size={22} color={c.accent} /></Pressable>
        </View>
      </View>

      <View style={s.row}>
        <View style={[s.tile, { width: 52, height: 52, borderRadius: 16, backgroundColor: c.amber }]}><Ionicons name="home" size={26} color={c.onAmber} /></View>
        <View style={{ flex: 1 }}><Text style={s.h1}>{name}</Text><Text style={s.hint}>{`${members.length} · ${currency}`}</Text></View>
      </View>

      {settled ? (
        <View style={[s.card, { alignItems: 'center', paddingVertical: 20, borderColor: c.accent }]}>
          <ZeroLogo width={150} />
          <Text style={{ color: c.accent, fontSize: 30, fontWeight: '800', marginTop: 8, textAlign: 'center' }}>{t('allSettled')}</Text>
          <Text style={{ color: c.amber, fontSize: 24, fontWeight: '800', textAlign: 'center' }}>{t('allSettledSub')}</Text>
          <Text style={[s.hint, { marginTop: 8, textAlign: 'center' }]}>{`${t('nobodyOwes')} ${name}.`}</Text>
        </View>
      ) : expenses.length > 0 ? (
        <View style={[s.card, { borderColor: c.accent }]}>
          <Text style={s.hint}>{myNet >= 0 ? t('youReceive') : t('youOwe')}</Text>
          <Text style={{ fontSize: 34, fontWeight: '800', color: myNet >= 0 ? c.pos : c.neg }}>{fmt(Math.abs(myNet), currency)}</Text>
          {debts.filter((d) => d.to === me?.id || d.from === me?.id).map((d, i) => (
            <Text key={i} style={s.hint}>{d.to === me?.id ? `${nameOf(d.from)} ${t('owes')} ${fmt(d.amountMinor, currency)}` : `${t('owes')} ${fmt(d.amountMinor, currency)} ${t('to')} ${nameOf(d.to)}`}</Text>
          ))}
          <View style={{ alignItems: 'flex-end', marginTop: 4 }}><Pill amber label={t('settle')} onPress={() => setTab('balances')} /></View>
        </View>
      ) : null}

      {!!error && <Text style={s.error}>{error}</Text>}

      {tab === 'expenses' && (
        <>
          <View style={s.inputRow}>
            <Ionicons name="search" size={18} color={c.muted} style={{ marginLeft: 12 }} />
            <TextInput style={s.input} placeholder={t('searchFull')} placeholderTextColor={c.muted} selectionColor={c.accent} value={query} onChangeText={setQuery} />
          </View>
          <View style={s.row}>
            <Dropdown value={view} accessibilityLabel={t('viewOpen')}
              options={[{ value: 'open', label: t('viewOpen') }, { value: 'settled', label: t('viewSettled') }]}
              onChange={(v) => { if (v === 'open') { setView('open'); setPeriod(current); } else { setView('settled'); setPeriod('all'); } }} />
            <Dropdown value={groupBy}
              options={[{ value: 'month', label: t('byMonth') }, { value: 'segment', label: t('bySegment') }, { value: 'list', label: t('byList') }]}
              onChange={(v) => setGroupBy(v as 'list' | 'month' | 'segment')} />
          </View>
          <View style={s.row}>
            <Dropdown value={catFilter ?? ''}
              options={[{ value: '', label: t('all') },
                ...categories.map((k) => { const ui = categoryUi(k); return { value: k.id, label: `${ui.emoji} ${ui.label}` }; }),
                { value: 'none', label: `🧾 ${t('noCategory')}` }]}
              onChange={(v) => setCatFilter(v === '' ? null : v)} />
            <Dropdown value={period} options={periodOptions(months, view === 'open' ? t('periodAll') : t('allPeriods'))} onChange={setPeriod} />
          </View>
          {hiddenOpen > 0 && <Text style={s.hint}>{`${t('openElsewhere')} (${hiddenOpen}). ${t('openElsewhereHint')}`}</Text>}
          {view === 'settled' && settlements.length > 0 && (
            <>
              <Text style={s.h2}>{t('history')}</Text>
              {settlements.map((x) => (
                <View key={x.id} style={[s.card, { gap: 8 }]}>
                  <View style={s.between}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>{`${nameOf(x.from_member)} ${t('paidTo')} ${nameOf(x.to_member)}`}</Text>
                      <Text style={s.cardSub}>{formatDate(x.settled_on)}</Text>
                    </View>
                    <Text style={s.cardTitle}>{fmt(Number(x.amount_base_minor), currency)}</Text>
                  </View>
                  {undoId === x.id ? (
                    <View style={{ gap: 8 }}>
                      <Text style={s.hint}>{t('confirmUndo')}</Text>
                      <View style={s.row}>
                        <Pressable style={[s.pill, { borderColor: c.neg }]} onPress={() => undoSettlement(x.id)}><Text style={[s.pillText, { color: c.neg }]}>{t('yesUndo')}</Text></Pressable>
                        <Pill label={t('cancel')} onPress={() => setUndoId(null)} />
                      </View>
                    </View>
                  ) : (
                    <Pressable onPress={() => setUndoId(x.id)}><Text style={[s.link, { color: c.neg }]}>{t('undo')}</Text></Pressable>
                  )}
                </View>
              ))}
            </>
          )}
          {shown.length === 0 && <Text style={s.hint}>{view === 'open' ? t('noOpen') : t('noSettledYet')}</Text>}
          {sections.map((sec) => (
            <View key={sec.key} style={{ gap: 10 }}>
              {!!sec.title && (
                <View style={s.between}>
                  <Text style={s.h2}>{sec.title}</Text>
                  <Text style={s.hint}>{fmt(sec.total, currency)}</Text>
                </View>
              )}
              {sec.items.map((x) => {
                const ef = effect(x);
                const cat = categoryUi(categories.find((k) => k.id === x.category_id));
                return (
                  <Pressable key={x.id} style={[s.card, s.row]} onPress={() => { setError(''); setConfirmDel(false); setDetail(x); }}>
                    <View style={s.tile}><Text style={{ fontSize: 22 }}>{cat.emoji}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle} numberOfLines={1}>{`${x.recurring_id ? '🔁 ' : ''}${x.series_total && x.series_total > 1 ? `${x.description}  ${x.series_index}/${x.series_total}` : x.description}`}</Text>
                      <Text style={s.cardSub} numberOfLines={1}>{`${formatDate(x.spent_on).slice(0, 5)} · ${nameOf(x.paid_by)} · ${fmt(Number(x.amount_minor), x.currency)}${x.currency !== currency ? ` ≈ ${fmt(Number(x.amount_base_minor), currency)}` : ''}`}</Text>
                      {!!x.notes && <Text style={[s.hint, { fontSize: 12 }]} numberOfLines={1}>{x.notes}</Text>}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[s.hint, { fontSize: 11 }]}>{ef.label}</Text>
                      {ef.value > 0 && <Text style={ef.style}>{fmt(ef.value, currency)}</Text>}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={c.muted} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={{ height: 80 }} />
        </>
      )}

      {tab === 'balances' && (
        <>
          <Text style={s.h2}>{t('balances')}</Text>
          {members.map((m) => (
            <View key={m.id} style={[s.card, s.between]}>
              <Text style={s.cardTitle}>{m.id === me?.id ? t('you') : m.display_name}</Text>
              <Text style={(net[m.id] ?? 0) >= 0 ? s.pos : s.neg}>{fmt(net[m.id] ?? 0, currency)}</Text>
            </View>
          ))}
          {debts.map((d, i) => {
            const keys = pixMulti[d.to] ?? [];
            const chosen = keys.find((k) => k.kind === pixChoice[i]) ?? keys[0];
            const key = chosen?.key;
            const canPix = currency === 'BRL' && !!key && d.from === me?.id;
            const code = canPix ? pixPayload({ key, amountMinor: d.amountMinor, name: nameOf(d.to) }) : '';
            return (
              <View key={i} style={[s.card, { gap: 10 }]}>
                <View style={s.between}>
                  <Text style={[s.text, { flex: 1 }]}>{`${nameOf(d.from)} ${t('owes')} ${fmt(d.amountMinor, currency)} ${t('to')} ${nameOf(d.to)}`}</Text>
                  {canPix && <Pill label={`Pix ${pixOpen === i ? '▴' : '▾'}`} on={pixOpen === i} onPress={() => setPixOpen(pixOpen === i ? null : i)} />}
                  <Pill amber label={t('settle')} onPress={() => settle(d.from, d.to, d.amountMinor)} />
                </View>
                {currency === 'BRL' && d.from === me?.id && !key && (
                  members.find((m) => m.id === d.to)?.user_id
                    ? <Text style={s.hint}>{`${nameOf(d.to)} ${t('pixMissing')}`}</Text>
                    : <Pressable onPress={() => setTab('members')}><Text style={s.hint}>{`${nameOf(d.to)} ${t('pixMissingGuest')}`}</Text></Pressable>
                )}
                {canPix && pixOpen === i && (
                  <View style={{ gap: 8 }}>
                    {keys.length > 1 && (
                      <>
                        <Text style={s.hint}>{`${nameOf(d.to)} ${t('pixPickKey')}`}</Text>
                        <View style={s.wrap}>
                          {keys.map((k) => (
                            <Pill key={k.kind} label={t(({ cpf: 'pixCpf', phone: 'pixPhone', email: 'pixEmail', random: 'pixRandom' } as const)[k.kind])} on={chosen?.kind === k.kind} onPress={() => setPixChoice({ ...pixChoice, [i]: k.kind })} />
                          ))}
                        </View>
                      </>
                    )}
                    <Text style={s.hint}>{`${t('pixKeyOf')} ${nameOf(d.to)}: ${key}`}</Text>
                    <Pressable style={s.button} onPress={() => copy(`c${i}`, code)}><Text style={s.buttonText}>{copied === `c${i}` ? t('pixCopied') : t('pixCopyCode')}</Text></Pressable>
                    <Pressable onPress={() => copy(`k${i}`, key)}><Text style={s.link}>{copied === `k${i}` ? t('pixCopied') : t('pixCopyKey')}</Text></Pressable>
                    <Text style={s.hint}>{t('pixNote')}</Text>
                  </View>
                )}
              </View>
            );
          })}
          {savedByPremium > 0 && <Text style={s.hint}>{`⭐ ${t('fewerPremium')} ${savedByPremium}.`}</Text>}
          {debts.length === 0 && <Text style={s.hint}>{`${t('nobodyOwes')} ${name}.`}</Text>}
          {!!error && <Text style={s.error}>{error}</Text>}

          <Text style={s.h2}>{t('summary')}</Text>
          <View style={s.row}><Dropdown value={statsPeriod} options={periodOptions(statsMonths, t('allPeriods'))} onChange={setStatsPeriod} /></View>
          {stats.count === 0 ? <Text style={s.hint}>{t('noData')}</Text> : (
            <>
              <View style={s.card}>
                <Text style={s.hint}>{t('totalSpent')}</Text>
                <Text style={{ fontSize: 30, fontWeight: '800', color: c.text }}>{fmt(stats.total, currency)}</Text>
                <Text style={s.hint}>{`${stats.count} ${stats.count === 1 ? t('expenseOne') : t('expenses').toLowerCase()}`}</Text>
              </View>
              <View style={s.wrap}>
                {members.map((m) => (
                  <View key={m.id} style={[s.card, { flexGrow: 1, flexBasis: '45%' }]}>
                    <Text style={s.hint}>{`${m.id === me?.id ? t('you') : m.display_name} ${t('paidWord')}`}</Text>
                    <Text style={s.cardTitle}>{fmt(stats.paid[m.id] ?? 0, currency)}</Text>
                    <Text style={s.hint}>{`${t('shareWord')}: ${fmt(stats.share[m.id] ?? 0, currency)}`}</Text>
                  </View>
                ))}
              </View>
              <View style={s.between}>
                <Text style={s.h2}>{t('segmentsTitle')}</Text>
                <Text style={s.hint}>{t('tapToSee')}</Text>
              </View>
              {stats.segs.map((g) => {
                const cat = categories.find((k) => k.id === g.key);
                const ui = categoryUi(cat);
                const pct = stats.total > 0 ? Math.round((g.total / stats.total) * 100) : 0;
                return (
                  <Pressable key={g.key} style={[s.card, { gap: 6 }]} onPress={() => {
                    const items = expenses.filter((x) => (statsPeriod === 'all' || x.spent_on.slice(0, 7) === statsPeriod) && (x.category_id ?? 'none') === g.key);
                    setCatFilter(g.key); setPeriod(statsPeriod); setQuery('');
                    setView(items.some((x) => !isSettled(x)) ? 'open' : 'settled');
                    setTab('expenses');
                  }}>
                    <View style={s.between}>
                      <Text style={s.cardTitle}>{cat ? `${ui.emoji} ${ui.label}` : `🧾 ${t('noCategory')}`}</Text>
                      <Text style={s.text}>{`${fmt(g.total, currency)} · ${pct}%`}</Text>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' }}>
                      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.accent, width: `${stats.max > 0 ? Math.max(3, Math.round((g.total / stats.max) * 100)) : 0}%` }} />
                    </View>
                    <Text style={s.hint}>{`${g.count} ${g.count === 1 ? t('expenseOne') : t('expenses').toLowerCase()}`}</Text>
                  </Pressable>
                );
              })}
            </>
          )}
          <View style={{ height: 80 }} />
        </>
      )}

      {tab === 'activity' && (
        <>
          <Text style={s.h2}>{t('activity')}</Text>
          {acts && acts.length === 0 && <Text style={s.hint}>{t('activityEmpty')}</Text>}
          {(acts ?? []).map((a) => {
            const who = members.find((m) => m.user_id && m.user_id === a.actor)?.display_name ?? t('someone');
            const d = a.data;
            const amount = d.amount_base_minor !== undefined ? fmt(d.amount_base_minor, currency) : '';
            const verb = ({ expense_added: t('actAdded'), expense_edited: t('actEdited'), expense_deleted: t('actDeleted'), expense_restored: t('actRestored'), settled: t('actSettled'), settle_undone: t('actUndone') } as Record<string, string>)[a.kind] ?? a.kind;
            const icon = ({ expense_added: 'add-circle-outline', expense_edited: 'create-outline', expense_deleted: 'trash-outline', expense_restored: 'arrow-undo-outline', settled: 'checkmark-done-outline', settle_undone: 'arrow-undo-outline' } as Record<string, keyof typeof Ionicons.glyphMap>)[a.kind] ?? 'ellipse-outline';
            const what = a.kind.startsWith('settle') ? `${nameOf(d.from ?? '')} → ${nameOf(d.to ?? '')}` : `${d.description ?? ''}${d.series_total && d.series_total > 1 ? ` (${d.series_total}x)` : ''}`;
            const dt = new Date(a.created_at);
            const stamp = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            return (
              <View key={a.id} style={[s.card, s.row]}>
                <View style={s.tile}><Ionicons name={icon} size={20} color={c.accent} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.text}><Text style={{ fontWeight: '800' }}>{who}</Text>{` ${verb} `}<Text style={{ fontWeight: '700' }}>{what}</Text></Text>
                  <Text style={s.hint}>{`${stamp}${amount ? ` · ${amount}` : ''}`}</Text>
                </View>
              </View>
            );
          })}
        </>
      )}

      {tab === 'members' && (
        <>
          <Text style={s.h2}>{t('groupSettings')}</Text>
          {me?.role !== 'owner' ? <Text style={s.hint}>{t('onlyOwner')}</Text> : (
            <View style={[s.card, { gap: 12 }]}>
              {nameEdit === null ? (
                <View style={s.between}>
                  <View style={{ flex: 1 }}><Text style={s.hint}>{t('groupName')}</Text><Text style={s.cardTitle}>{name}</Text></View>
                  <Pressable hitSlop={10} accessibilityLabel={`${t('edit')} ${t('groupName')}`} onPress={() => { setError(''); setNotice(''); setNameEdit(name); }}><Ionicons name="create-outline" size={22} color={c.accent} /></Pressable>
                </View>
              ) : (
                <>
                  <Field label={t('groupName')} value={nameEdit} onChangeText={setNameEdit} autoFocus />
                  <View style={s.row}>
                    <Pill amber label={t('save')} onPress={saveGroupName} />
                    <Pill label={t('cancel')} onPress={() => setNameEdit(null)} />
                  </View>
                </>
              )}
              <View style={{ height: 1, backgroundColor: c.border }} />
              {curEdit === null ? (
                <View style={{ gap: 6 }}>
                  <View style={s.between}>
                    <View style={{ flex: 1 }}><Text style={s.hint}>{t('currency').split(' (')[0]}</Text><Text style={s.cardTitle}>{currency}</Text></View>
                    {expenses.length === 0 && settlements.length === 0 && (
                      <Pressable hitSlop={10} onPress={() => { setError(''); setNotice(''); setCurEdit(currency); }}><Ionicons name="create-outline" size={22} color={c.accent} /></Pressable>
                    )}
                  </View>
                  {(expenses.length > 0 || settlements.length > 0) && <Text style={s.hint}>{t('currencyLocked')}</Text>}
                </View>
              ) : (
                <>
                  <CurrencyPicker value={curEdit} onChange={setCurEdit} />
                  <View style={s.row}>
                    <Pill amber label={t('save')} onPress={saveGroupCurrency} />
                    <Pill label={t('cancel')} onPress={() => setCurEdit(null)} />
                  </View>
                </>
              )}
              <View style={{ height: 1, backgroundColor: c.border }} />
              {!delGroup ? (
                <Pressable onPress={() => setDelGroup(true)}><Text style={[s.link, { color: c.neg, textAlign: 'left' }]}>{t('deleteGroup')}</Text></Pressable>
              ) : (
                <View style={{ gap: 8 }}>
                  <Text style={s.hint}>{t('deleteGroupWarn')}</Text>
                  <View style={s.row}>
                    <Pressable style={[s.pill, { borderColor: c.neg }]} onPress={removeGroup}><Text style={[s.pillText, { color: c.neg }]}>{t('yesDeleteGroup')}</Text></Pressable>
                    <Pill label={t('cancel')} onPress={() => setDelGroup(false)} />
                  </View>
                </View>
              )}
            </View>
          )}
          {!!notice && <Text style={s.pos}>{notice}</Text>}
          {!!error && <Text style={s.error}>{error}</Text>}

          <Text style={s.h2}>{t('members')}</Text>
          <View style={s.wrap}>{members.map((m) => <View key={m.id} style={s.pill}><Text style={s.pillText}>{m.display_name}</Text></View>)}</View>
          <Text style={s.hint}>{t('addMember')}</Text>
          <Field label={t('memberName')} placeholder={`${t('eg')} Franciely`} value={guest} onChangeText={setGuest} />
          <Pressable style={[s.button, !guest.trim() && s.disabled]} disabled={!guest.trim()} onPress={addGuest}><Text style={s.buttonText}>{t('add')}</Text></Pressable>

          {members.some((m) => !m.user_id) && (
            <>
              <Text style={s.h2}>{t('pixGuests')}</Text>
              <Text style={s.hint}>{t('pixGuestsHint')}</Text>
              {members.filter((m) => !m.user_id).map((m) => (
                <View key={m.id} style={[s.card, { gap: 10 }]}>
                  <View style={s.between}>
                    <View style={{ flex: 1 }}><Text style={s.cardTitle}>{m.display_name}</Text><Text style={s.cardSub}>{pixKeys[m.id] ?? t('pixNone')}</Text></View>
                    <Pressable hitSlop={10} onPress={() => setGuestPix(guestPix?.id === m.id ? null : { id: m.id, type: pixKeys[m.id] ? pixKeyType(pixKeys[m.id]!) : 'cpf', text: pixKeys[m.id] ?? '', msg: '' })}>
                      <Ionicons name="create-outline" size={22} color={c.accent} />
                    </Pressable>
                  </View>
                  {guestPix?.id === m.id && (
                    <>
                      <View style={s.wrap}>
                        {([['cpf', 'pixCpf'], ['phone', 'pixPhone'], ['email', 'pixEmail'], ['random', 'pixRandom']] as const).map(([k, label]) => (
                          <Pill key={k} label={t(label)} on={guestPix.type === k} onPress={() => setGuestPix({ ...guestPix, type: k, msg: '' })} />
                        ))}
                      </View>
                      <Field label="" placeholder={t('pixKeyPlaceholder')} value={guestPix.text} autoCapitalize="none" onChangeText={(v: string) => setGuestPix({ ...guestPix, text: v, msg: '' })} />
                      {!!guestPix.msg && <Text style={s.error}>{guestPix.msg}</Text>}
                      <View style={s.row}>
                        <Pill amber label={t('pixSave')} onPress={() => saveGuestPix()} />
                        {!!pixKeys[m.id] && <Pill label={t('pixRemove')} onPress={() => saveGuestPix(true)} />}
                      </View>
                    </>
                  )}
                </View>
              ))}
            </>
          )}

          <Text style={s.h2}>{t('catSection')}</Text>
          {categories.map((cat) => {
            const ui = categoryUi(cat);
            const editingThis = catEdit?.id === cat.id;
            return (
              <View key={cat.id} style={[s.card, { gap: 8 }]}>
                {editingThis && catEdit ? (
                  <>
                    <Field label={t('catName')} value={catEdit.name} onChangeText={(v) => setCatEdit({ ...catEdit, name: v })} autoFocus />
                    <Field label={t('emojiField')} hint={t('emojiHint')} placeholder="🏷️" maxLength={8} value={catEdit.emoji} onChangeText={(em) => setCatEdit({ ...catEdit, emoji: em })} />
                    <View style={s.row}>
                      <Pill amber label={t('save')} onPress={async () => { if (await saveCategory(catEdit.name, cat.id, catEdit.emoji.trim() || null)) setCatEdit(null); }} />
                      <Pill label={t('cancel')} onPress={() => setCatEdit(null)} />
                    </View>
                  </>
                ) : (
                  <View style={s.between}>
                    <View style={[s.row, { flex: 1 }]}>
                      <View style={s.tile}><Text style={{ fontSize: 22 }}>{ui.emoji}</Text></View>
                      <Text style={s.cardTitle}>{ui.label}</Text>
                    </View>
                    <View style={s.row}>
                      <Pressable hitSlop={10} onPress={() => { setError(''); setCatEdit({ id: cat.id, name: ui.label, emoji: ui.emoji }); }}><Ionicons name="create-outline" size={22} color={c.accent} /></Pressable>
                      <Pressable hitSlop={10} onPress={() => setCatDel(cat.id)}><Ionicons name="trash-outline" size={22} color={c.neg} /></Pressable>
                    </View>
                  </View>
                )}
                {catDel === cat.id && (
                  <View style={{ gap: 8 }}>
                    <Text style={s.hint}>{t('catDeleteHint')}</Text>
                    <View style={s.row}>
                      <Pressable style={[s.pill, { borderColor: c.neg }]} onPress={() => removeCategory(cat.id)}><Text style={[s.pillText, { color: c.neg }]}>{t('yesDelete')}</Text></Pressable>
                      <Pill label={t('cancel')} onPress={() => setCatDel(null)} />
                    </View>
                  </View>
                )}
              </View>
            );
          })}
          {catEdit?.id === null ? (
            <View style={s.card}>
              <Field label={t('catName')} value={catEdit.name} onChangeText={(v) => setCatEdit({ ...catEdit, name: v })} autoFocus />
              <Field label={t('emojiField')} hint={t('emojiHint')} placeholder="🏷️" maxLength={8} value={catEdit.emoji} onChangeText={(em) => setCatEdit({ ...catEdit, emoji: em })} />
              <View style={s.row}>
                <Pill amber label={t('add')} onPress={async () => { if (await saveCategory(catEdit.name, null, catEdit.emoji.trim() || null)) setCatEdit(null); }} />
                <Pill label={t('cancel')} onPress={() => setCatEdit(null)} />
              </View>
            </View>
          ) : (
            <Pressable onPress={() => { setError(''); setCatEdit({ id: null, name: '', emoji: '' }); }}><Text style={s.link}>{`+ ${t('catNew')}`}</Text></Pressable>
          )}
          {!!error && <Text style={s.error}>{error}</Text>}

          <Text style={s.h2}>{t('backupExport')}</Text>
          <Text style={s.hint}>{t('backupHelp')}</Text>
          <Pressable style={[s.button, usage?.plan !== 'premium' && { opacity: 0.7 }]} onPress={exportBackup}><Text style={s.buttonText}>{`${usage?.plan !== 'premium' ? '🔒 ' : ''}${t('backupExport')}`}</Text></Pressable>
          <Pressable style={[s.button, usage?.plan !== 'premium' && { opacity: 0.7 }]} onPress={exportCsv}><Text style={s.buttonText}>{`${usage?.plan !== 'premium' ? '🔒 ' : ''}${t('csvExport')}`}</Text></Pressable>
          {!!backupMsg && <Text style={s.hint}>{backupMsg}</Text>}

          {recurring.length > 0 && (
            <>
              <Text style={s.h2}>{t('recurringTitle')}</Text>
              {recurring.map((r) => {
                const next = recurringDate(r.start_date, r.frequency, r.done);
                const freq = r.frequency === 'weekly' ? t('repeatWeekly') : r.frequency === 'monthly' ? t('repeatMonthly') : t('repeatYearly');
                return (
                  <View key={r.id} style={[s.card, { gap: 6 }]}>
                    <View style={s.between}>
                      <Text style={[s.cardTitle, { flex: 1 }]} numberOfLines={1}>{`🔁 ${r.description}`}</Text>
                      <Text style={s.text}>{fmt(r.amount_minor, currency)}</Text>
                    </View>
                    <Text style={s.hint}>{`${freq} · ${r.active ? `${t('recurringNext')}: ${formatDate(next)}` : t('recurringPaused')}`}</Text>
                    <View style={s.wrap}>
                      <Pill label={r.active ? t('recurringPause') : t('recurringResume')} onPress={() => toggleRecurring(r)} />
                      <Pill amber={delAsk === r.id} label={delAsk === r.id ? t('recurringConfirm') : t('recurringDelete')} onPress={() => deleteRecurring(r)} />
                    </View>
                  </View>
                );
              })}
              <Text style={s.hint}>{t('recurringHelp')}</Text>
            </>
          )}

          <Text style={s.h2}>{t('invite')}</Text>
          {!inviteCode ? (
            <>
              <Text style={s.hint}>{t('inviteHelp')}</Text>
              <Pressable style={s.button} onPress={makeInvite}><Text style={s.buttonText}>{t('invite')}</Text></Pressable>
            </>
          ) : (
            <View style={s.card}>
              <Text selectable style={s.code}>{prettyCode(inviteCode)}</Text>
              <Text style={s.hint}>{t('inviteValid')}</Text>
              <Pressable style={[s.button, { marginTop: 10 }]} onPress={shareInvite}><Text style={s.buttonText}>{t('inviteShare')}</Text></Pressable>
              <Text style={[s.hint, { textAlign: 'center' }]}>{t('inviteShareHint')}</Text>
              <Pressable style={[s.button, { marginTop: 6 }]} onPress={shareCodeOnly}><Text style={s.buttonText}>{t('inviteShareCode')}</Text></Pressable>
              <Text style={[s.hint, { textAlign: 'center' }]}>{t('inviteShareCodeHint')}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 22 }}>
                <Pressable onPress={() => copy('invite', inviteLink(inviteCode))}><Text style={s.link}>{copied === 'invite' ? t('pixCopied') : t('inviteCopyLink')}</Text></Pressable>
                <Pressable onPress={() => copy('invitecode', prettyCode(inviteCode))}><Text style={s.link}>{copied === 'invitecode' ? t('pixCopied') : t('inviteCopyCode')}</Text></Pressable>
              </View>
            </View>
          )}
          <View style={{ height: 80 }} />
        </>
      )}
    </Screen>
  );
}
