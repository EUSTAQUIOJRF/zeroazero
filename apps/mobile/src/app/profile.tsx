import { normalizePixKey, type PixKeyType } from '@zeroazero/core';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Field } from '@/components/Field';
import { LanguagePills } from '@/components/LanguagePills';
import { Pill } from '@/components/Pill';
import { Screen } from '@/components/Screen';
import { useLang } from '@/lib/lang';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { useTheme, useUi } from '@/lib/theme';

type Usage = { plan: string; used_today: number; daily_limit: number | null };

function Row({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const s = useUi(); const { c } = useTheme();
  return (
    <Pressable style={[s.row, { paddingVertical: 12 }]} onPress={onPress}>
      <View style={s.tile}><Ionicons name={icon} size={20} color={c.accent} /></View>
      <Text style={[s.cardTitle, { flex: 1 }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  );
}

function Section({ icon, title, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; children: React.ReactNode }) {
  const s = useUi(); const { c } = useTheme();
  return (
    <View style={[s.card, { padding: 16, gap: 12 }]}>
      <View style={s.row}><Ionicons name={icon} size={18} color={c.amber} /><Text style={s.h2}>{title}</Text></View>
      {children}
    </View>
  );
}

export default function Profile() {
  const router = useRouter();
  const s = useUi();
  useLang();
  const { c, mode, setMode } = useTheme();
  const { session } = useSession();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pixType, setPixType] = useState<PixKeyType>('cpf');
  const [pixText, setPixText] = useState('');
  const [pixSaved, setPixSaved] = useState<Partial<Record<PixKeyType, string>>>({});
  const [pixMsg, setPixMsg] = useState('');

  // recarrega o plano ao voltar da tela de assinatura
  useFocusEffect(useCallback(() => { supabase.rpc('my_usage').then(({ data }) => { if (data) setUsage(data); }); }, []));
  useEffect(() => {
    supabase.rpc('my_pix_keys').then(({ data }) => {
      const map: Partial<Record<PixKeyType, string>> = {};
      for (const r of (Array.isArray(data) ? data : []) as { kind: PixKeyType; pix_key: string }[]) map[r.kind] = r.pix_key;
      setPixSaved(map);
      const first = (['cpf', 'phone', 'email', 'random'] as const).find((k) => map[k]);
      if (first) { setPixType(first); setPixText(map[first]!); }
    });
  }, []);

  // cada aba mostra a chave guardada daquele tipo (ou vazio)
  function pickPixType(k: PixKeyType) { setPixType(k); setPixText(pixSaved[k] ?? ''); setPixMsg(''); }
  async function savePix() {
    const key = normalizePixKey(pixType, pixText);
    if (!key) { setPixMsg(t('pixInvalid')); return; }
    const { error: e } = await supabase.rpc('set_pix_key', { p_kind: pixType, p_key: key });
    if (e) { setPixMsg(t('errGeneric')); return; }
    setPixSaved({ ...pixSaved, [pixType]: key }); setPixText(key); setPixMsg(t('pixSaved'));
  }
  async function removePix() {
    const { error: e } = await supabase.rpc('set_pix_key', { p_kind: pixType, p_key: '' });
    if (e) { setPixMsg(t('errGeneric')); return; }
    const next = { ...pixSaved }; delete next[pixType];
    setPixSaved(next); setPixText(''); setPixMsg('');
  }
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function removeAccount() {
    if (busy) return;
    setBusy(true); setError('');
    const { error: e } = await supabase.rpc('delete_account');
    if (e) { setBusy(false); setError(t('errGeneric')); return; }
    await supabase.auth.signOut();
  }

  if (deleting)
    return (
      <Screen center>
        <Text style={s.title}>{t('deleteAccount')}</Text>
        <Text style={s.text}>{t('deleteAccountWarn')}</Text>
        <Field label={t('deleteAccountType')} value={word} onChangeText={setWord} autoCapitalize="characters" />
        <Pressable
          style={[s.button, { backgroundColor: c.neg }, (word.trim().toUpperCase() !== t('deleteWord') || busy) && s.disabled]}
          disabled={word.trim().toUpperCase() !== t('deleteWord') || busy} onPress={removeAccount}>
          <Text style={s.buttonText}>{t('yesDeleteAccount')}</Text>
        </Pressable>
        {!!error && <Text style={s.error}>{error}</Text>}
        <Pressable onPress={() => { setDeleting(false); setWord(''); setError(''); }}><Text style={s.link}>{t('back')}</Text></Pressable>
      </Screen>
    );

  const email = session?.user.email ?? '';
  const premium = usage?.plan === 'premium';
  const limited = usage && usage.daily_limit !== null;
  const ratio = limited ? Math.min(1, usage.used_today / (usage.daily_limit as number)) : 0;
  return (
    <Screen>
      <Pressable onPress={back} style={{ alignSelf: 'flex-start', padding: 4 }}><Ionicons name="arrow-back" size={24} color={c.text} /></Pressable>

      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: c.amber }}>
          <Text style={{ fontSize: 36, fontWeight: '800', color: c.onAccent }}>{(email[0] ?? '?').toUpperCase()}</Text>
        </View>
        <Text style={s.cardTitle}>{email}</Text>
        <View style={{ backgroundColor: premium ? c.amber : c.tile, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 14 }}>
          <Text style={{ fontWeight: '800', color: premium ? c.onAmber : c.text }}>{premium ? `⭐ ${t('planPremium')}` : t('planFree')}</Text>
        </View>
        <Pressable onPress={() => router.push('/premium')} style={{ paddingVertical: 4 }}>
          <Text style={s.link}>{premium ? t('premManage') : `⭐ ${t('premCta')}`}</Text>
        </Pressable>
        {limited && (
          <View style={{ width: '70%', gap: 4 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: c.tile, overflow: 'hidden' }}>
              <View style={{ width: `${ratio * 100}%`, height: 8, backgroundColor: ratio >= 1 ? c.neg : c.accent }} />
            </View>
            <Text style={[s.hint, { textAlign: 'center' }]}>{`${usage.used_today}/${usage.daily_limit} ${t('planFreeInfo')}`}</Text>
          </View>
        )}
      </View>

      <Section icon="color-palette-outline" title={`${t('language')} · ${t('appearance')}`}>
        <LanguagePills />
        <View style={s.wrap}>
          <Pill label={t('themeSystem')} on={mode === 'system'} onPress={() => setMode('system')} />
          <Pill label={t('themeLight')} on={mode === 'light'} onPress={() => setMode('light')} />
          <Pill label={t('themeDark')} on={mode === 'dark'} onPress={() => setMode('dark')} />
        </View>
      </Section>

      <Section icon="cash-outline" title={t('pixTitle')}>
        <Text style={s.hint}>{t('pixDesc')}</Text>
        <View style={s.wrap}>
          {([['cpf', 'pixCpf'], ['phone', 'pixPhone'], ['email', 'pixEmail'], ['random', 'pixRandom']] as const).map(([k, label]) => (
            <Pill key={k} label={`${pixSaved[k] ? '✓ ' : ''}${t(label)}`} on={pixType === k} onPress={() => pickPixType(k)} />
          ))}
        </View>
        <Field label="" placeholder={t('pixKeyPlaceholder')} value={pixText} onChangeText={(v: string) => { setPixText(v); setPixMsg(''); }} autoCapitalize="none" />
        <Pressable style={s.button} onPress={savePix}><Text style={s.buttonText}>{t('pixSave')}</Text></Pressable>
        {!!pixMsg && <Text style={pixMsg === t('pixSaved') ? s.hint : s.error}>{pixMsg}</Text>}
        {!!pixSaved[pixType] && <Pressable onPress={removePix}><Text style={[s.link, { paddingVertical: 0 }]}>{t('pixRemove')}</Text></Pressable>}
      </Section>

      <View style={[s.card, { paddingVertical: 4 }]}>
        <Row icon="download-outline" label={t('importTitle')} onPress={() => router.push('/import')} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <Row icon="help-circle-outline" label={t('help')} onPress={() => router.push('/help')} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <Row icon="shield-checkmark-outline" label={t('privacy')} onPress={() => router.push('/privacy')} />
      </View>

      <Pressable style={[s.card, s.row, { justifyContent: 'center' }]} onPress={() => supabase.auth.signOut()}>
        <Ionicons name="log-out-outline" size={20} color={c.text} /><Text style={s.cardTitle}>{t('signOut')}</Text>
      </Pressable>
      <Pressable onPress={() => setDeleting(true)}><Text style={[s.link, { color: c.neg }]}>{t('deleteAccount')}</Text></Pressable>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
