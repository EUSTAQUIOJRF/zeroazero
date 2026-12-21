# Assinaturas (RevenueCat) — como tudo se liga

Fluxo: app (react-native-purchases) → loja (Apple/Google) → RevenueCat → webhook (Edge Function `revenuecat-webhook`) → `apply_rc_event` → tabela `entitlements` → app lê o plano pelo servidor (`my_usage`).

O id do usuário do Supabase é o "App User ID" no RevenueCat (o app chama `configure({appUserID})`).

## Passos
1. App Store Connect: acordo "Aplicativos Pagos" + banco/impostos; app com bundle `br.app.zeroazero`; grupo de assinatura `0a0 Premium` com `premium_mensal` (R$ 6,99 no Brasil; US$ 1,99 nos EUA e no resto do mundo) e `premium_anual` (R$ 69,90 no Brasil; US$ 14,99 nos EUA e no resto do mundo). Se a Apple não tiver o valor exato, usar o mais próximo.
2. RevenueCat: projeto, app iOS, chave "In-App Purchase" da Apple; produtos importados; entitlement **`premium`** com os dois produtos; offering **default** (current) com pacotes Monthly e Annual.
3. Supabase: rodar `supabase/migrations/0016_assinaturas.sql` (SQL Editor, só esse arquivo).
4. Supabase > Edge Functions > nova função `revenuecat-webhook`: colar `supabase/functions/revenuecat-webhook/index.ts`; **desligar "Verify JWT"**; criar o segredo `REVENUECAT_WEBHOOK_AUTH` (um texto longo e aleatório).
5. RevenueCat > Integrations > Webhooks: URL `https://<projeto>.supabase.co/functions/v1/revenuecat-webhook`, cabeçalho Authorization = o mesmo valor do segredo, ambientes Produção e Sandbox.
6. EAS: criar `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (visibilidade plaintext) e refazer o build.
7. Teste com conta sandbox da Apple. Botão "Send test event" do RevenueCat deve devolver 200.

## Regras do webhook
- Compra/renovação/reativação/troca/extensão: premium até `expiration_at_ms`.
- `EXPIRATION`: volta ao grátis. Cancelamento comum não muda nada (vale até o fim do período).
- Reembolso (`CANCELLATION` por `CUSTOMER_SUPPORT`): encerra na hora.
- Avisos fora de ordem são ignorados (`rc_event_ms`). Usuários sem UUID válido são ignorados.
