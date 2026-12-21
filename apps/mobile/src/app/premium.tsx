import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { useLang } from '@/lib/lang';
import { buy, loadPlans, purchasesEnabled, restore, type Plan } from '@/lib/purchases';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { useTheme, useUi } from '@/lib/theme';

const SITE = 'https://zeroazero.app.br';

async function fetchPlan(): Promise<string | null> {
  const { data } = await supabase.rpc('my_usage');
  return data?.plan ?? null;
}

export default function Premium() {
  const router = useRouter();
  const s = useUi();
  const { c } = useTheme();
  useLang();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [picked, setPicked] = useState<'monthly' | 'annual'>('annual');
  const [isPremium, setIsPremium] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetchPlan().then((p) => setIsPremium(p === 'premium'));
    if (!purchasesEnabled) { setPlans([]); return; }
    loadPlans().then(setPlans).catch(() => { setPlans([]); setError(t('premErrPlans')); });
  }, []);

  // O servidor é a fonte da verdade: depois da compra, espera o aviso do RevenueCat chegar ao banco.
  async function waitPremium(): Promise<boolean> {
    for (let i = 0; i < 10; i++) {
      if ((await fetchPlan()) === 'premium') return true;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  }

  async function subscribe() {
    const plan = plans?.find((p) => p.id === picked);
    if (!plan) return;
    setBusy(true); setError(''); setMsg('');
    try {
      if ((await buy(plan)) === 'ok') {
        setMsg(t('premActivating'));
        if (await waitPremium()) { setIsPremium(true); setMsg(''); }
      }
    } catch { setError(t('premErrBuy')); }
    setBusy(false);
  }

  async function doRestore() {
    setBusy(true); setError(''); setMsg('');
    try {
      await restore();
      if (await waitPremium()) { setIsPremium(true); setMsg(t('premRestored')); }
      else setMsg(t('premRestored'));
    } catch { setError(t('premErrBuy')); }
    setBusy(false);
  }

  const monthly = plans?.find((p) => p.id === 'monthly');
  const annual = plans?.find((p) => p.id === 'annual');
  const savePct = monthly && annual ? Math.round((1 - annual.price / (monthly.price * 12)) * 100) : 0;
  const benefits = ['premB1', 'premB2', 'premB3', 'premB4', 'premB5', 'premB6', 'premB7'] as const;

  return (
    <Screen>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ alignSelf: 'flex-start', padding: 4 }}>
        <Ionicons name="arrow-back" size={24} color={c.text} />
      </Pressable>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 44 }}>⭐</Text>
        <Text style={s.title}>{t('premTitle')}</Text>
        <Text style={[s.hint, { textAlign: 'center' }]}>{t('premSub')}</Text>
      </View>

      <View style={[s.card, { padding: 16, gap: 10 }]}>
        {benefits.map((k) => (
          <View key={k} style={s.row}>
            <Ionicons name="checkmark-circle" size={20} color={c.accent} />
            <Text style={[s.cardTitle, { flex: 1, fontWeight: '500' }]}>{t(k)}</Text>
          </View>
        ))}
      </View>

      {isPremium ? (
        <View style={[s.card, { padding: 16, gap: 8, alignItems: 'center' }]}>
          <Text style={s.cardTitle}>{t('premThanks')}</Text>
          {purchasesEnabled && (
            <Pressable onPress={() => Linking.openURL('https://apps.apple.com/account/subscriptions')}>
              <Text style={s.link}>{t('premManage')}</Text>
            </Pressable>
          )}
        </View>
      ) : !purchasesEnabled ? (
        <Text style={[s.hint, { textAlign: 'center' }]}>{t('premSoon')}</Text>
      ) : plans === null ? (
        <View style={{ alignItems: 'center', gap: 8 }}><ActivityIndicator color={c.accent} /><Text style={s.hint}>{t('premLoading')}</Text></View>
      ) : plans.length === 0 ? (
        <Text style={[s.error, { textAlign: 'center' }]}>{error || t('premErrPlans')}</Text>
      ) : (
        <>
          {[annual, monthly].filter((p): p is Plan => !!p).map((p) => {
            const on = picked === p.id;
            return (
              <Pressable key={p.id} onPress={() => setPicked(p.id)}
                style={[s.card, { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, borderColor: on ? c.accent : c.border }]}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? c.accent : c.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>{p.id === 'annual' ? t('premAnnual') : t('premMonthly')}</Text>
                  {p.id === 'annual' && savePct > 0 && <Text style={[s.hint, { color: c.amber, fontWeight: '700' }]}>{`${t('premSave')} ${savePct}%`}</Text>}
                </View>
                <Text style={s.cardTitle}>{`${p.priceString}${p.id === 'annual' ? t('premPerYear') : t('premPerMonth')}`}</Text>
              </Pressable>
            );
          })}
          <Pressable style={[s.button, busy && s.disabled]} disabled={busy} onPress={subscribe}>
            {busy ? <ActivityIndicator color={c.onAccent} /> : <Text style={s.buttonText}>{t('premSubscribe')}</Text>}
          </Pressable>
          <Pressable onPress={doRestore} disabled={busy} style={{ alignItems: 'center', padding: 8 }}>
            <Text style={s.link}>{t('premRestore')}</Text>
          </Pressable>
        </>
      )}

      {!!msg && <Text style={[s.hint, { textAlign: 'center' }]}>{msg}</Text>}
      {!!error && plans && plans.length > 0 && <Text style={[s.error, { textAlign: 'center' }]}>{error}</Text>}

      <Text style={[s.hint, { textAlign: 'center', fontSize: 12 }]}>{t('premLegal')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
        <Pressable onPress={() => Linking.openURL(`${SITE}/termos/`)}><Text style={s.link}>{t('premTerms')}</Text></Pressable>
        <Pressable onPress={() => Linking.openURL(`${SITE}/privacidade/`)}><Text style={s.link}>{t('premPrivacy')}</Text></Pressable>
      </View>
    </Screen>
  );
}
