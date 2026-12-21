import { apportion, convertScaled, installmentDates, parseRate, rateFromScaled, splitExact, splitPercent, type RecurringFrequency } from '@zeroazero/core';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { categoryUi } from '@/lib/categories';
import { fetchRate } from '@/lib/fx';
import { t } from '@/lib/i18n';
import {
  currencySymbol, decimalMark, fmt, formatDate, minorToInput, parseAmount, parseAmountOrZero, parseDate,
  shiftDays, todayLocal,
} from '@/lib/money';
import { useTheme, useUi } from '@/lib/theme';
import { Field } from './Field';
import { Pill } from './Pill';
import { Screen } from './Screen';

export type FormMember = { id: string; display_name: string; user_id: string | null };
export type FormCategory = { id: string; name: string; emoji?: string | null };
export type DraftRow = { amount_minor: number; amount_base_minor: number; spent_on: string; shares: { member_id: string; share_base_minor: number }[] };
export type ExpenseDraft = {
  description: string; notes: string; paidBy: string; categoryId: string | null;
  currency: string; rate: number; rows: DraftRow[];
  /** Se preenchido, vira uma despesa recorrente (modelo no servidor) em vez de uma despesa avulsa. */
  repeat?: RecurringFrequency;
};
/** Despesa existente, para editar: `amountMinor` na moeda dela, `baseMinor` e `shares` na moeda do grupo. */
export type FormInitial = {
  description: string; notes: string; amountMinor: number; baseMinor: number; currency: string; rate: number;
  paidBy: string; categoryId: string | null; spentOn: string; shares: { member_id: string; share_base_minor: number }[];
};
const COMMON_CUR = ['USD', 'EUR', 'GBP', 'ARS', 'CLP', 'MXN', 'CAD', 'AUD', 'CHF', 'JPY'];
type Mode = 'equal' | 'percent' | 'exact' | 'full';

type Props = {
  title: string;
  members: FormMember[];
  me?: FormMember;
  currency: string;
  categories: FormCategory[];
  initial?: FormInitial;
  premium: boolean;
  usageNote?: string;
  /** Devolve '' se deu certo ou o texto do erro. */
  onSubmit: (d: ExpenseDraft) => Promise<string>;
  /** Cria uma categoria e devolve o id, ou null (e mostra o erro). */
  onCreateCategory?: (name: string, emoji: string) => Promise<string | null>;
  onCancel: () => void;
};

/** Divisão inicial em porcentagem: 100% repartido por igual, com o resto nos primeiros. */
function equalPercents(n: number): string[] {
  const base = Math.floor(10000 / n);
  const extra = 10000 - base * n;
  return Array.from({ length: n }, (_, i) => String((base + (i < extra ? 1 : 0)) / 100).replace('.', decimalMark()));
}

function percentOf(text: string): number | null {
  const s = text.trim().replace(',', '.');
  if (s === '') return 0;
  return /^\d+(\.\d{1,2})?$/.test(s) ? parseFloat(s) : null;
}

export function ExpenseForm({ title, members, me, currency, categories, initial, premium, usageNote, onSubmit, onCreateCategory, onCancel }: Props) {
  const s = useUi();
  const { c } = useTheme();

  // Estado inicial: ao editar, tenta reconhecer divisão igual; senão mostra os valores exatos.
  const initShares = initial ? Object.fromEntries(initial.shares.map((x) => [x.member_id, x.share_base_minor])) : {};
  const positives = members.filter((m) => (initShares[m.id] ?? 0) > 0).map((m) => m.id);
  const wasEqual = !!initial && positives.length > 0 &&
    JSON.stringify(apportion(initial.baseMinor, positives.map(() => 1))) ===
      JSON.stringify(members.filter((m) => positives.includes(m.id)).map((m) => initShares[m.id]));

  const [desc, setDesc] = useState(initial?.description ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [amount, setAmount] = useState(initial ? minorToInput(initial.amountMinor) : '');
  const [payer, setPayer] = useState(initial?.paidBy ?? me?.id ?? members[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [dateText, setDateText] = useState(formatDate(initial?.spentOn ?? todayLocal()));
  const [mode, setMode] = useState<Mode>(!initial || wasEqual ? 'equal' : 'exact');
  const [among, setAmong] = useState<string[]>(initial && positives.length ? positives : members.map((m) => m.id));
  const [percents, setPercents] = useState<string[]>(() => equalPercents(members.length));
  const [exacts, setExacts] = useState<string[]>(() =>
    initial && positives.length
      ? (() => { const parts = apportion(initial.amountMinor, positives.map((id) => initShares[id] ?? 0)); let k = 0; return members.map((m) => (positives.includes(m.id) ? minorToInput(parts[k++] ?? 0) : '')); })()
      : members.map(() => ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [curCode, setCurCode] = useState(initial?.currency ?? currency);
  const [useOther, setUseOther] = useState(!!initial && initial.currency !== currency && !COMMON_CUR.includes(initial.currency));
  const [rateText, setRateText] = useState(initial && initial.currency !== currency ? String(initial.rate).replace('.', decimalMark()) : '');
  const [rateNote, setRateNote] = useState('');
  const [rateBusy, setRateBusy] = useState(false);
  const rateManual = useRef(!!initial && initial.currency !== currency);
  const [installOn, setInstallOn] = useState(false);
  const [repeat, setRepeat] = useState<RecurringFrequency | null>(null);
  const [installText, setInstallText] = useState('2');
  const foreign = curCode !== currency;

  // Busca a cotação do dia quando a moeda ou a data mudam (a menos que a pessoa tenha digitado a sua).
  useEffect(() => {
    if (!foreign) { setRateText(''); setRateNote(''); return; }
    const iso = parseDate(dateText);
    if (!iso || rateManual.current || !/^[A-Z]{3}$/.test(curCode)) return;
    let alive = true;
    setRateBusy(true); setRateNote('');
    fetchRate(curCode, currency, iso).then((r) => {
      if (!alive) return;
      setRateBusy(false);
      if (r) { setRateText(String(Math.round(r.rate * 1e6) / 1e6).replace('.', decimalMark())); setRateNote(r.source); }
      else setRateNote('FAIL');
    });
    return () => { alive = false; };
  }, [curCode, dateText, foreign, currency]);

  function pickCurrency(code: string, other = false) {
    if (code !== currency && !premium) { setError(t('errPremium')); return; }
    setError('');
    rateManual.current = false; setRateNote('');
    setUseOther(other); setCurCode(code); if (code === currency) setInstallOn((v) => v);
  }

  const total = parseAmount(amount);
  const ordered = members.filter((m) => among.includes(m.id));

  /** Partes por membro, na ordem de `members`, ou o motivo de não fechar. */
  function computeShares(): { ok: true; shares: number[] } | { ok: false; error: string } {
    if (total === null) return { ok: false, error: t('errAmount') };
    if (mode === 'equal') {
      if (ordered.length === 0) return { ok: false, error: t('errPickPeople') };
      const parts = apportion(total, ordered.map(() => 1));
      let k = 0;
      return { ok: true, shares: members.map((m) => (among.includes(m.id) ? parts[k++] ?? 0 : 0)) };
    }
    if (mode === 'full') {
      const others = members.filter((m) => m.id !== payer);
      if (others.length === 0) return { ok: false, error: t('errPickPeople') };
      const parts = apportion(total, others.map(() => 1));
      let k = 0;
      return { ok: true, shares: members.map((m) => (m.id === payer ? 0 : parts[k++] ?? 0)) };
    }
    if (mode === 'percent') {
      const p = percents.map(percentOf);
      if (p.some((x) => x === null)) return { ok: false, error: t('errSplitInvalid') };
      const r = splitPercent(total, p as number[]);
      return r.ok ? { ok: true, shares: r.shares } : { ok: false, error: t('errSplitPercent') };
    }
    const v = exacts.map(parseAmountOrZero);
    if (v.some((x) => x === null)) return { ok: false, error: t('errSplitInvalid') };
    const r = splitExact(total, v as number[]);
    return r.ok ? { ok: true, shares: r.shares } : { ok: false, error: t('errSplitExact') };
  }

  /** Com 2 pessoas, o outro percentual se completa sozinho; com 3 ou mais é manual. */
  function setPercent(i: number, v: string) {
    setPercents((cur) => {
      const next = cur.map((x, j) => (j === i ? v : x));
      if (members.length === 2) {
        const p = percentOf(v);
        const other = 1 - i;
        next[other] = p === null || p > 100 ? '' : String(Math.round((100 - p) * 100) / 100).replace('.', decimalMark());
      }
      return next;
    });
  }

  const [newCat, setNewCat] = useState<string | null>(null);
  const [newEmoji, setNewEmoji] = useState('');
  async function addCategory() {
    if (!onCreateCategory || newCat === null) return;
    const id = await onCreateCategory(newCat, newEmoji.trim());
    if (id) { setCategoryId(id); setNewCat(null); }
  }

  function switchMode(next: Mode) {
    if (next === 'exact' && mode !== 'exact') {
      const r = computeShares();
      if (r.ok) setExacts(r.shares.map((x) => (x > 0 ? minorToInput(x) : '')));
    }
    setMode(next);
    setError('');
  }

  /** Monta as linhas (uma por parcela): valor na moeda da despesa, valor convertido e partes na moeda do grupo. */
  function buildRows(): { ok: true; rows: DraftRow[]; rate: number } | { ok: false; error: string } {
    if (total === null) return { ok: false, error: t('errAmount') };
    const iso = parseDate(dateText);
    if (!iso) return { ok: false, error: t('errDate') };
    const r = computeShares();
    if (!r.ok) return r;
    let scaled = 1_000_000;
    if (foreign) {
      if (!/^[A-Z]{3}$/.test(curCode)) return { ok: false, error: t('errInvalid') };
      const p = parseRate(rateText);
      if (p === null) return { ok: false, error: t('errRate') };
      scaled = p;
    }
    const n = installOn && !initial ? Number(installText) : 1;
    if (!Number.isInteger(n) || n < 1 || n > 60 || (installOn && n < 2)) return { ok: false, error: t('errInstallments') };
    const amounts = apportion(total, Array.from({ length: n }, () => 1));
    const dates = installmentDates(iso, n);
    const rows: DraftRow[] = [];
    for (let i = 0; i < n; i++) {
      const a = amounts[i] ?? 0;
      const base = foreign ? convertScaled(a, scaled) : a;
      if (a <= 0 || base <= 0) return { ok: false, error: t('errAmount') };
      const parts = apportion(base, r.shares);
      rows.push({
        amount_minor: a, amount_base_minor: base, spent_on: dates[i] ?? iso,
        shares: members.map((m, k) => ({ member_id: m.id, share_base_minor: parts[k] ?? 0 })).filter((x) => x.share_base_minor > 0),
      });
    }
    return { ok: true, rows, rate: rateFromScaled(scaled) };
  }

  async function submit() {
    setError('');
    if (!desc.trim()) { setError(t('errNeedDesc')); return; }
    if (repeat && foreign) { setError(t('errRecurringBase')); return; }
    const b = buildRows();
    if (!b.ok) { setError(b.error); return; }
    setBusy(true);
    const err = await onSubmit({ description: desc.trim(), notes: notes.trim(), paidBy: payer, categoryId, currency: curCode, rate: b.rate, rows: b.rows, ...(repeat ? { repeat } : {}) });
    setBusy(false);
    if (err) setError(err);
  }

  // Resumo ao vivo (soma das porcentagens / quanto falta nos valores)
  const pSum = percents.reduce((a, x) => a + (percentOf(x) ?? 0), 0);
  const eSum = exacts.reduce((a, x) => a + (parseAmountOrZero(x) ?? 0), 0);
  const eDiff = (total ?? 0) - eSum;
  const preview = mode === 'equal' && total !== null && ordered.length > 0 ? apportion(total, ordered.map(() => 1)) : null;
  const who = (m: FormMember) => (m.id === me?.id ? t('you') : m.display_name);

  return (
    <Screen dim={0.4}>
      <View style={s.between}>
        <Pressable onPress={onCancel} hitSlop={12}><Ionicons name="close" size={26} color={c.text} /></Pressable>
        <Text style={s.cardTitle}>{title}</Text>
        <View style={{ width: 26 }} />
      </View>

      <View style={{ alignItems: 'center', marginTop: 16 }}>
        <Text style={s.hint}>{`${t('amountLabel')} (${curCode || '…'})`}</Text>
        <View style={s.row}>
          <Text style={{ color: c.amber, fontSize: 22, fontWeight: '800' }}>{currencySymbol(curCode || currency)}</Text>
          <TextInput style={{ color: c.text, fontSize: 48, fontWeight: '700', minWidth: 120, textAlign: 'center' }}
            placeholder={`0${decimalMark()}00`} placeholderTextColor={c.muted} selectionColor={c.accent}
            keyboardType="decimal-pad" value={amount} onChangeText={setAmount} autoFocus={!initial} />
        </View>
        <Text style={s.hint}>{t('amountHint')}</Text>
      </View>

      <Text style={s.label}>{t('expenseCurrency')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
        {Array.from(new Set([currency, ...COMMON_CUR])).map((code) => (
          <Pill key={code} label={code !== currency && !premium ? `🔒 ${code}` : code} on={!useOther && curCode === code} onPress={() => pickCurrency(code)} />
        ))}
        <Pill label={!premium ? `🔒 ${t('currencyOther')}` : t('currencyOther')} on={useOther} onPress={() => { if (!premium) { setError(t('errPremium')); return; } setUseOther(true); setCurCode(''); rateManual.current = false; }} />
      </ScrollView>
      {useOther && (
        <Field label={t('currencyOtherLabel')} placeholder="EUR" autoCapitalize="characters" autoCorrect={false} maxLength={3}
          value={curCode} onChangeText={(v) => { rateManual.current = false; setCurCode(v.toUpperCase().replace(/[^A-Z]/g, '')); }} />
      )}
      {foreign && (
        <View style={s.card}>
          <Field label={`${t('rate')} (1 ${curCode || '?'} = ? ${currency})`} hint={t('rateHint')} keyboardType="decimal-pad"
            value={rateText} onChangeText={(v) => { rateManual.current = true; setRateText(v); }} />
          {rateBusy && <Text style={s.hint}>{t('rateFetching')}</Text>}
          {rateNote === 'FAIL' && <Text style={s.error}>{t('rateFail')}</Text>}
          {!!rateNote && rateNote !== 'FAIL' && <Text style={s.hint}>{`${t('rateSource')}: ${rateNote}`}</Text>}
          {(() => { const b = buildRows(); return b.ok ? <Text style={s.text}>{`${fmt(total ?? 0, curCode)} ${t('equalsTo')} ${fmt(b.rows.reduce((a, x) => a + x.amount_base_minor, 0), currency)}`}</Text> : null; })()}
        </View>
      )}

      <Field label={t('description')} placeholder={`${t('eg')} Mercado`} value={desc} onChangeText={setDesc} />

      <Field label={t('notes')} value={notes} onChangeText={setNotes} />

      <Text style={s.label}>{t('category')}</Text>
      <View style={s.wrap}>
        {categories.map((cat) => {
          const ui = categoryUi(cat);
          const on = categoryId === cat.id;
          return (
            <Pressable key={cat.id} style={[s.pill, s.row, { gap: 6 }, on && s.pillOn]} onPress={() => setCategoryId(on ? null : cat.id)}>
              <Text style={{ fontSize: 16 }}>{ui.emoji}</Text>
              <Text style={[s.pillText, on && s.pillTextOn]}>{ui.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {!!onCreateCategory && (newCat === null ? (
        <Pressable onPress={() => setNewCat('')}><Text style={s.link}>{`+ ${t('catNew')}`}</Text></Pressable>
      ) : (
        <View style={s.card}>
          <Field label={t('catName')} value={newCat} onChangeText={setNewCat} autoFocus />
          <Field label={t('emojiField')} hint={t('emojiHint')} placeholder="🏷️" maxLength={8} value={newEmoji} onChangeText={setNewEmoji} />
          <View style={s.row}>
            <Pill amber label={t('add')} onPress={addCategory} />
            <Pill label={t('cancel')} onPress={() => setNewCat(null)} />
          </View>
        </View>
      ))}

      <Field label={t('date')} hint={t('dateHint')} value={dateText} onChangeText={setDateText} keyboardType="numbers-and-punctuation" placeholder={formatDate(todayLocal())} />
      <View style={s.wrap}>
        <Pill label={t('dateToday')} onPress={() => setDateText(formatDate(todayLocal()))} />
        <Pill label={t('dateYesterday')} onPress={() => setDateText(formatDate(shiftDays(todayLocal(), -1)))} />
      </View>

      {!initial && (
        <>
          <View style={s.wrap}>
            <Pill label={!premium ? `🔒 ${t('installments')}` : t('installments')} on={installOn}
              onPress={() => { if (!premium) { setError(t('errPremium')); return; } setError(''); setRepeat(null); setInstallOn((v) => !v); }} />
            <Pill label={!premium ? `🔒 🔁 ${t('repeat')}` : `🔁 ${t('repeat')}`} on={repeat !== null}
              onPress={() => { if (!premium) { setError(t('errPremium')); return; } setError(''); setInstallOn(false); setRepeat((v) => (v ? null : 'monthly')); }} />
          </View>
          {repeat && (
            <View style={s.card}>
              <View style={s.wrap}>
                <Pill label={t('repeatWeekly')} on={repeat === 'weekly'} onPress={() => setRepeat('weekly')} />
                <Pill label={t('repeatMonthly')} on={repeat === 'monthly'} onPress={() => setRepeat('monthly')} />
                <Pill label={t('repeatYearly')} on={repeat === 'yearly'} onPress={() => setRepeat('yearly')} />
              </View>
              <Text style={s.hint}>{t('repeatHint')}</Text>
            </View>
          )}
          {installOn && (
            <View style={s.card}>
              <Field label={t('installmentsCount')} hint={t('installmentsHint')} keyboardType="number-pad" maxLength={2} value={installText} onChangeText={(v) => setInstallText(v.replace(/[^0-9]/g, ''))} />
              {(() => { const b = buildRows(); return b.ok && b.rows.length > 1
                ? <Text style={s.text}>{`${b.rows.length}x ${fmt(b.rows[0]?.amount_minor ?? 0, curCode)} · ${formatDate(b.rows[0]?.spent_on ?? '')} → ${formatDate(b.rows[b.rows.length - 1]?.spent_on ?? '')}`}</Text> : null; })()}
            </View>
          )}
        </>
      )}

      <Text style={s.h2}>{t('paidBy')}</Text>
      <View style={s.wrap}>{members.map((m) => <Pill key={m.id} label={who(m)} on={payer === m.id} onPress={() => setPayer(m.id)} />)}</View>

      <Text style={s.h2}>{t('splitMode')}</Text>
      <View style={s.wrap}>
        <Pill label={t('splitEqual')} on={mode === 'equal'} onPress={() => switchMode('equal')} />
        <Pill label={t('splitPercent')} on={mode === 'percent'} onPress={() => switchMode('percent')} />
        <Pill label={t('splitExact')} on={mode === 'exact'} onPress={() => switchMode('exact')} />
        <Pill label={t('splitFull')} on={mode === 'full'} onPress={() => switchMode('full')} />
      </View>
      {mode === 'full' && <Text style={s.hint}>{t('splitFullHint')}</Text>}

      {mode === 'equal' && members.map((m) => {
        const on = among.includes(m.id);
        const k = ordered.findIndex((o) => o.id === m.id);
        return (
          <Pressable key={m.id} style={[s.card, s.between]} onPress={() => setAmong((cur) => (on ? cur.filter((x) => x !== m.id) : [...cur, m.id]))}>
            <View style={s.row}><Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.accent : c.muted} /><Text style={s.text}>{who(m)}</Text></View>
            <Text style={s.text}>{preview && on && k >= 0 ? fmt(preview[k] ?? 0, curCode || currency) : ''}</Text>
          </Pressable>
        );
      })}

      {mode === 'percent' && (
        <>
          {members.map((m, i) => (
            <View key={m.id} style={[s.card, s.between]}>
              <Text style={s.text}>{who(m)}</Text>
              <View style={[s.row, { gap: 4 }]}>
                <TextInput style={{ color: c.text, fontSize: 16, minWidth: 64, textAlign: 'right', borderBottomWidth: 1, borderColor: c.border }}
                  keyboardType="decimal-pad" placeholder="0" placeholderTextColor={c.muted} selectionColor={c.accent}
                  value={percents[i]} onChangeText={(v) => setPercent(i, v)} />
                <Text style={s.hint}>%</Text>
              </View>
            </View>
          ))}
          <Text style={Math.round(pSum * 100) === 10000 ? s.pos : s.neg}>{`${t('percentSum')}: ${String(Math.round(pSum * 100) / 100).replace('.', decimalMark())}%`}</Text>
        </>
      )}

      {mode === 'exact' && (
        <>
          {members.map((m, i) => (
            <View key={m.id} style={[s.card, s.between]}>
              <Text style={s.text}>{who(m)}</Text>
              <View style={[s.row, { gap: 4 }]}>
                <Text style={s.hint}>{currencySymbol(curCode || currency)}</Text>
                <TextInput style={{ color: c.text, fontSize: 16, minWidth: 80, textAlign: 'right', borderBottomWidth: 1, borderColor: c.border }}
                  keyboardType="decimal-pad" placeholder={`0${decimalMark()}00`} placeholderTextColor={c.muted} selectionColor={c.accent}
                  value={exacts[i]} onChangeText={(v) => setExacts((cur) => cur.map((x, j) => (j === i ? v : x)))} />
              </View>
            </View>
          ))}
          {total !== null && (
            <Text style={eDiff === 0 ? s.pos : s.neg}>
              {eDiff === 0 ? `${t('percentSum')}: ${fmt(eSum, curCode || currency)}` : eDiff > 0 ? `${t('remaining')}: ${fmt(eDiff, curCode || currency)}` : `${t('over')}: ${fmt(-eDiff, curCode || currency)}`}
            </Text>
          )}
        </>
      )}

      {(() => {
        const b = buildRows();
        if (!b.ok) return null;
        const first = b.rows[0];
        const owes = (first?.shares ?? []).map((x) => ({ m: members.find((mm) => mm.id === x.member_id), v: x.share_base_minor })).filter((x) => x.m && x.v > 0 && x.m.id !== payer);
        return (
          <View style={[s.card, { borderColor: c.accent }]}>
            {owes.length === 0
              ? <Text style={s.text}>{t('nobodyOwesPreview')}</Text>
              : owes.map(({ m, v }) => <Text key={m!.id} style={s.text}>{`→ ${who(m!)} ${t('stayOwing')} ${fmt(v, currency)}`}</Text>)}
            {b.rows.length > 1 && <Text style={s.hint}>{`(${t('installmentOf')} 1/${b.rows.length})`}</Text>}
          </View>
        );
      })()}

      {!!error && <Text style={s.error}>{error}</Text>}
      <Pressable style={[s.button, busy && s.disabled]} disabled={busy} onPress={submit}><Text style={s.buttonText}>{t('save')}</Text></Pressable>
      {!!usageNote && <Text style={[s.hint, { textAlign: 'center' }]}>{usageNote}</Text>}
    </Screen>
  );
}
