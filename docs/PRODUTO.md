# 0a0 — desenho do produto

**Status:** rascunho 2. Atualizado em 14/12/2026 com as suas respostas à seção 11.
**Legenda:** ✅ **Decidido** = veio de você. 💡 **Proposta** = suposição minha, para você aceitar, mudar ou recusar. ❓ **Em aberto** = precisa da sua decisão (lista na seção 11).

## 0. O que já foi decidido

- ✅ O app novo é **gratuito para baixar**, com **até 3 lançamentos por dia** no plano grátis (era 2; mudou em 16/12/2026, depois do primeiro teste).
- ✅ O **plano premium** libera todos os recursos que o app atual já tem e alguns novos, no estilo do Splitwise.
- ✅ O casal continua usando o **app atual (PWA)** enquanto o produto novo é construído. O PWA fica no repositório `meio-a-meio` e só recebe correções.
- ✅ Build na nuvem com **Expo / EAS**. Desenvolvimento no Windows durante a semana e no Mac aos fins de semana. A conta Apple Developer já existe.
- ✅ **Grátis × premium** (seção 3) e **regras do limite diário**: aprovados como propostos.
- ✅ **Plataformas:** iPhone **e Android** desde o início.
- ✅ **Login:** só por **e-mail** (sem login social).
- ✅ **Convidados sem conta** nos grupos: sim.
- ✅ **Idiomas:** português do Brasil e inglês.
- ✅ **Cobrança:** planos **mensal e anual**.
- ✅ **Migração** do casal: só depois de uns 2 semanas de uso do app novo em teste.
- ✅ **Preço (revisado em 20/12/2026):** **R$ 6,99 por mês** e **R$ 49,99 por ano**; nos EUA e no resto do mundo **US$ 1,99 por mês** e **US$ 10,99 por ano** (o Brasil tem preço próprio em reais). Se a Apple não tiver o valor exato, usa-se o ponto de preço mais próximo.
- ✅ **Acesso:** e-mail com **código** enviado ao e-mail (sem senha).
- ✅ **Custo zero ou próximo de zero no início** (seção 4.1), inclusive câmbio gratuito e armazenamento sem custo.
- ✅ **Nome definitivo: 0a0** ("zero a zero"), escolhido em 15/12/2026. Lembra o placar de empate, o 50/50 e a soma zero. Identificador técnico dos apps: `br.app.zeroazero` (o Android não aceita segmento começando por número). Pesquisa nas lojas feita pelo próprio usuário: nenhum app com esse nome. **Falta a pesquisa no INPI** (classes 9, 36, 42 e 35) e de domínio/redes. "Meio a Meio" continua só como nome do app antigo (PWA) do casal.

## 1. Visão

Um app para **dividir despesas em grupos** (casal, república, viagem, amigos) com saldos claros, acerto simples e várias moedas, feito para o Brasil e em português.

💡 Diferenciais possíveis, a validar antes de prometer na loja:

- **Pensado no Brasil**: parcelas mensais de compras no cartão (o app atual já faz) e acerto via Pix.
- **Simplicidade**: poucas telas, saldo sempre visível.
- **Funciona offline** e sincroniza sozinho.

A lista de recursos de concorrentes (Splitwise e outros) deve ser conferida **direto no app e no site deles** antes de fechar o que é premium. Evitamos copiar nome, visual e ícones.

## 2. Público

Primeiro, casais. Depois, grupos pequenos (viagens, repúblicas, amigos). 💡 O produto já nasce com **grupos de N pessoas**, mesmo que o primeiro uso seja de duas.

## 3. Grátis × Premium

✅ Limite do grátis: **3 lançamentos por dia** (decidido em 16/12/2026; antes 2). O resto da tabela é 💡 proposta minha.

| Recurso | Grátis | Premium |
|---|---|---|
| Lançar despesas | 3 por dia | Sem limite |
| Formas de dividir (meio a meio, %, valores, integral) | ✅ | ✅ |
| Saldo e acerto de contas | ✅ | ✅ |
| Grupos e pessoas | ✅ | ✅ |
| Histórico completo | ✅ | ✅ |
| Acerto por Pix ("copia e cola" com o valor) | ✅ (depois do MVP) | ✅ |
| Parcelas mensais | — | ✅ |
| Várias moedas com cotação automática | — | ✅ |
| Busca avançada | — | ✅ |
| Resumo por segmento e gráficos | — | ✅ |
| Segmentos personalizados | — | ✅ |
| Exportar planilha (CSV) | — | ✅ |
| Lembretes e notificações | — | ✅ |
| Novos (a definir): comprovante em foto, lembrete de dívida, recorrência de despesas fixas | — | ✅ |

### Regras do limite diário

Cada linha é 💡 proposta e precisa da sua decisão:

1. **O que conta:** cada despesa criada. Um parcelamento (por exemplo 3x) conta **1**. Editar e excluir não contam. Acertos de contas **não contam**, para ninguém ficar impedido de quitar uma dívida.
2. **De quem é o limite:** de cada **usuário** (quem lança), não do grupo.
3. **O que é "dia":** meia-noite no fuso do perfil do usuário.
4. **Quem decide:** o **servidor**. O app mostra o contador, mas a regra é aplicada no banco, porque a do celular pode ser burlada.
5. **Offline:** o app deixa lançar sem internet. Ao sincronizar, se passar do limite, o lançamento fica "pendente de plano" e o usuário vê o convite para assinar. Nada é apagado.
6. **Exigências da loja:** botão "Restaurar compras" e termos claros no paywall (preço, período, renovação automática).

## 3.1 Recursos futuros e ordem de entrada

✅ Aprovado em 14/12/2026, a partir de recursos vistos em outro app (DivideJá). Ordem proposta, depois do MVP da fase 2:

| Ordem | Recurso | Plano | Observação |
|---|---|---|---|
| 1 | **Acerto por Pix** (gerar o código "copia e cola" com o valor) | Grátis | Diferencial para o Brasil, e o Splitwise não tem. Só gera o código. O app **não movimenta dinheiro** nem se integra a banco |
| 2 | **Convite por link** e **confirmação de pagamento** (quem recebeu confirma) | Grátis | Fecha o ciclo do acerto |
| 3 | **Menos transferências** (quem paga quem com o mínimo de pagamentos) | Grátis para grupos de até 3 pessoas. Premium acima disso 💡 | Só faz diferença com 3 ou mais pessoas |
| 4 | **Grupos temáticos** (viagem, churrasco, aniversário, casa) com ícone e rótulo | Grátis | Barato de fazer e deixa o app mais amigável |
| 5 | **Cofrinho do evento** (contribuição antecipada para um caixa comum) | Premium | Mexe com saldo de caixa. Precisa de desenho próprio. Versão 2 |

**Fora do escopo por enquanto:** lista de compras colaborativa e controle de bebidas por rodada. É outro produto, e dilui o foco em casal e grupo fixo.

**Posicionamento:** o app é feito para o **dia a dia de casal e grupo fixo** (parcelas, várias moedas, saldo contínuo), não para eventos pontuais.

## 4. Preço e comissão

✅ Planos **mensal** e **anual**. 💡 Valores abaixo são proposta, a confirmar nas lojas.

### Preços dos concorrentes (pesquisa de dez/2026)

Os preços variam por país, loja e promoção, e os blogs divergem entre si. Use como ordem de grandeza.

| App | Plano pago | Grátis |
|---|---|---|
| **Splitwise Pro** | US$ 4,99/mês ou US$ 39,99/ano nos EUA (alguns relatam US$ 49,99 ou 59,99/ano na tela de assinatura). Na Europa, € 5,99/mês ou € 47,99/ano. Cobrado **por pessoa** | 3 a 4 lançamentos por dia, com anúncios |
| **Settle Up Premium** | US$ 3,99/mês ou US$ 19,99/ano | Sem limite diário publicado, com anúncios |
| **Splital Pro** | € 19,99/ano | Limitado |
| **Splid Plus** | US$ 3,99 **uma vez só** | Grupos limitados, sem anúncios |
| **Tricount** | Nenhum | Totalmente grátis |

Fontes: [Splitwise (Hippo Split)](https://hipposplit.com/blog/splitwise-review/), [EconoGlance](https://www.econoglance.com/blog/splitwise-pro-price-2026), [GoodShare](https://goodshare.app/blog/splitwise-alternatives/), [Splital](https://splital.com/blog/splitwise-pro-vs-free).

Leituras úteis:
- A faixa de mercado é **US$ 20 a 60 por ano**. Splitwise fica no topo e Settle Up na base.
- O limite do **nosso grátis (3/dia)** fica no mesmo nível do Splitwise (3 a 4/dia). Vale reavaliar depois de ver o uso real.
- Há concorrente 100% grátis (Tricount). O premium precisa se justificar por **parcelas, multimoeda e resumos**, que são o nosso diferencial.
- O Splitwise cobra por pessoa. ❓ No nosso caso, uma assinatura cobre só quem assina, ou o **grupo todo**? Cobrir o grupo seria um argumento de venda, mas custa receita e é mais complexo.

### Splitwise Pro no Brasil (App Store, telas enviadas em 14/12/2026)

| Item | Valor |
|---|---|
| Mensal | R$ 9,90 (vários pacotes iguais), e um de R$ 19,90 |
| Anual | R$ 99,90, e um de R$ 149,90 |

O que o Splitwise Pro oferece, segundo a descrição deles na loja: (1) recibos em alta resolução na nuvem, com 10 GB; (2) leitura de recibos por OCR e divisão por item; (3) backup em JSON baixável pelo site; (4) conversão de moedas com o Open Exchange Rates; (5) ferramenta de gastos por categoria; (6) busca em todo o histórico.

✅ **Objetivo definido por você:** oferecer o **mesmo que o Splitwise, mais barato**.

### ✅ Preço definido

| Plano | Splitwise Brasil | DIVIDE | Diferença |
|---|---|---|---|
| Mensal | R$ 9,90 | **R$ 6,99** | cerca de 29% menor |
| Anual | R$ 99,90 | **R$ 49,99** | cerca de 50% menor. Equivale a R$ 4,17 por mês |

Em dólar (EUA e resto do mundo): **US$ 1,99 por mês** e **US$ 10,99 por ano**. O anual equivale a cerca de 7,2 meses (BRL) e 5,5 meses (USD) de mensalidade, ou seja, desconto de uns 40% (BRL) e 54% (USD) sobre 12 meses mensais. O valor do anual em dólar pode ser revisto (ex.: US$ 14,99) se o desconto parecer excessivo. O desconto grande empurra para o anual (menos cancelamento e menos cobranças). Se achar excessivo, o anual pode subir depois (ex.: R$ 59,90); aumento exige consentimento de quem já assina. Valor anterior: R$ 6,90 e R$ 69,90. 💡 Teste grátis de 7 dias no anual é opcional.

**Itens do Splitwise Pro que têm custo recorrente** (leitura de recibo por foto com OCR, recibos na nuvem, câmbio pago): ✅ ficam **fora do início**. Entram só quando a receita cobrir o custo, com limite de espaço por usuário. Até lá:
- **Câmbio:** usar uma API gratuita e confirmar os termos de uso comercial. Se não permitir, trocar por provedor pago no momento do lançamento.
- **Fotos de comprovante:** sem armazenamento próprio no início. Se entrar antes, usar o espaço gratuito do Supabase Storage (1 GB no plano grátis, conferir) com compressão da foto.
- **Backup/exportação:** arquivo gerado no aparelho, sem custo de servidor.

- Descontando a comissão das lojas (seção abaixo), R$ 49,99 por ano rende cerca de R$ 42 líquidos na Apple (com comissão de 15%) antes de impostos.

### Comissão das lojas

**Apple, no Brasil** (mudou em junho de 2026, **confirmar no App Store Connect antes de precificar**):

- Desde 18/06/2026, apps na App Store no Brasil podem oferecer **métodos de pagamento alternativos** e **links para um site** para concluir a compra. A Apple não faz reembolso nesses casos.
- A comissão foi reduzida para **10% para a grande maioria dos desenvolvedores**, incluindo os do Programa de Pequenas Empresas.
- Usando o sistema de compras da Apple, há ainda uma **taxa de processamento de 5%**, segundo a imprensa.

Fontes: [Apple Brasil](https://www.apple.com/br/newsroom/2026/06/apple-announces-changes-to-ios-in-brazil/), [Jornal de Brasília](https://jornaldebrasilia.com.br/noticias/economia/apple-libera-sistema-de-pagamentos-em-aplicativos-no-brasil-apos-acordo-com-o-cade/), [TecMundo](https://www.tecmundo.com.br/mercado/413975-apple-oficializa-lojas-externas-no-brasil-e-outros-meios-de-pagamento-na-app-store.htm).

**Google Play:** a comissão e as regras de pagamento alternativo devem ser **conferidas no Play Console**. Não pesquisei neste rascunho.

💡 Começar com o **sistema de compras de cada loja** (mais simples, com restauração e reembolso tratados por ela) e reavaliar o pagamento alternativo quando houver receita.

## 4.1 Princípio: custo zero (ou quase) no início

✅ Definido em 14/12/2026: todo o custo do app, no começo, deve ser **zero ou próximo de zero**. Quando houver dúvida entre uma opção paga e uma gratuita, escolhe-se a gratuita, e o limite dela vira um item de monitoramento.

| Item | Escolha gratuita | Limite / cuidado | Quando passa a custar |
|---|---|---|---|
| **Câmbio** | **Frankfurter** (sem chave, uso comercial permitido, código aberto) como principal. **ExchangeRate-API (endpoint aberto)** como reserva | Taxas diárias, sem garantia de disponibilidade. A reserva exige **link de atribuição** e proíbe redistribuir os dados. O app busca as taxas **direto do aparelho** (não passa pelo nosso servidor) e guarda em cache por dia | Se algum deles sair do ar ou mudar os termos: trocar de provedor |
| **Banco, login e funções** | **Supabase Free** | 500 MB de banco, 50 mil usuários ativos por mês, 5 GB de tráfego, 1 GB de arquivos. **Pausa após 1 semana sem uso**. **Só 2 projetos ativos** na conta. **Sem backup automático no plano grátis** | Perto de 400 MB de banco, ou ao precisar de backup/sem pausa: plano Pro, US$ 25 por mês |
| **Build do app** | **EAS Free** | 15 builds de iOS e 15 de Android por mês, fila de baixa prioridade. Acabando a cota, **não cobra**: só espera a virada do mês | Se a cota não bastar: plano Starter, US$ 19 por mês |
| **Contas de loja** | Apple Developer já paga | Google Play tem taxa única (confirmar o valor) | — |
| **Política de privacidade e termos** | Páginas estáticas no GitHub Pages | — | — |
| **Envio do código de login por e-mail** | A confirmar | O e-mail embutido do Supabase costuma ter limite muito baixo de envios. Provavelmente precisaremos de um serviço de e-mail com plano gratuito | Se passar do plano gratuito |
| **Assinaturas** | RevenueCat tem plano grátis (confirmar o limite) ou validação direta no servidor | — | — |
| **Fotos de comprovante e OCR** | Fora do início | — | Ver seção 4 |

**Pontos que exigem decisão:**
1. **Projetos Supabase:** a conta grátis tem 2 projetos ativos. Hoje um é o do app do casal (PWA). O novo **desenvolvimento** ocuparia o segundo. Um **projeto de produção** só caberá depois de migrar o casal e desligar o PWA, ou com plano pago.
2. **Backup:** como o plano grátis não faz backup, vamos gerar cópias periódicas por conta própria (por exemplo uma rotina gratuita no GitHub Actions, com o resultado guardado em local privado) e oferecer exportação ao usuário.
3. **Pausa:** com usuários reais o projeto não fica parado, mas mantemos a rotina de "ping" diária enquanto o uso for pequeno.

## 5. Modelo de dados (Postgres no Supabase)

Rascunho conceitual. O SQL de verdade vem na fase 1.

**Dinheiro:** todo valor é guardado em **centavos inteiros** (`bigint`), nunca em decimal. 💡 Regra do centavo que sobra: o resto da divisão é distribuído **um centavo por vez**, na ordem fixa de entrada dos membros no grupo. A regra é a mesma no app e no servidor e tem teste. Isso corrige o "meio centavo" do app atual (ver `spec/regras-do-app-atual.md`, seção 8).

| Tabela | Para que serve | Campos principais |
|---|---|---|
| `profiles` | Dados do usuário | id (igual ao do login), nome, moeda padrão, idioma, **fuso** |
| `groups` | Um grupo de pessoas | id, nome, **moeda principal**, criado por |
| `group_members` | Quem está no grupo | grupo, usuário (pode ser vazio para "convidado sem conta"), nome de exibição, papel |
| `expenses` | Uma despesa | grupo, descrição, valor em centavos, moeda, **cotação** na data, data, segmento, observação, série de parcelas, criado por, `version`, excluído em |
| `expense_payments` | **Quem pagou** quanto | despesa, membro, centavos |
| `expense_shares` | **Quem consumiu** quanto | despesa, membro, centavos |
| `settlements` | Acertos entre duas pessoas | grupo, de, para, centavos, moeda, cotação, data |
| `categories` | Segmentos | grupo, nome, emoji |
| `entitlements` | Plano do usuário | usuário, plano, origem (Apple), validade. **Só o servidor escreve** |
| `usage_daily` | Contador do limite grátis | usuário, dia, quantidade |

Decisões embutidas:

- **Pagamentos e consumos em linhas separadas** permitem, no futuro, várias pessoas pagando a mesma despesa, sem migrar o banco. A tela inicial mostra um pagador só, como hoje.
- **Saldo de cada membro** = tudo o que pagou − tudo o que consumiu ± acertos, na moeda principal do grupo, usando a cotação gravada em cada lançamento (igual ao app atual).
- **Acerto** é sempre entre duas pessoas. 💡 O "quem paga quem" mínimo do grupo (simplificar dívidas) entra depois do MVP.
- **Segurança por linha (RLS):** um usuário só enxerga e altera grupos de que é membro. **Escritas** passam por funções do servidor (`create_expense` etc.), que validam plano, limite diário e permissões. O app nunca recebe chave secreta.
- ✅ **Convidados sem conta** (membro que existe só pelo nome): sim. Mais tarde a pessoa pode criar conta e assumir o nome dela no grupo.

## 6. Arquitetura

💡 Escolhas iniciais, revisáveis:

- **App:** Expo (React Native) + TypeScript, com navegação por arquivos (Expo Router). Interface **nativa**, não uma página web empacotada.
- **Regras financeiras:** um pacote TypeScript puro (`packages/core`), sem tela, testado com `spec/golden-vectors.json`. É a parte mais cara de errar, então fica isolada.
- **Banco e login:** Supabase (Postgres, Auth, RLS, Edge Functions). Acesso só por **e-mail com código** (uma senha de uso único enviada ao e-mail, sem senha fixa). Sem login social, o que evita a regra da Apple de oferecer "Entrar com a Apple". Se um dia entrar Google ou Apple, rever isso.
- **Offline:** banco local no aparelho (SQLite) com fila de envio. 💡 Primeiro uma versão simples (a última edição vale por linha, como hoje, mas com número de versão para detectar conflito).
- **Assinaturas:** compras dentro do app pela **Apple e pelo Google Play**, validadas por um serviço intermediário (por exemplo RevenueCat, que cobre as duas lojas) ou direto no servidor. Um webhook grava em `entitlements`.
- **Câmbio:** hoje o app usa serviços gratuitos. Para produção, conferir os termos de uso comerciais e escolher um provedor com garantia.
- **Notificações:** `expo-notifications` (push da Apple e do Google).
- **Idiomas:** português do Brasil e inglês desde o início, com textos separados do código (i18n). Moeda e data seguem a região do aparelho.
- **Builds:** EAS Build e EAS Submit na nuvem, direto do Windows. GitHub Actions para testes automáticos.
- **Ambientes:** pelo menos um projeto Supabase de **desenvolvimento** e um de **produção**.
- **Testes:** unitários do núcleo financeiro, testes de RLS no banco e, mais tarde, testes de tela.

Estrutura sugerida do repositório:

```
app/              Expo (telas)
packages/core/    regras de divisão, saldo, moedas e parcelas (TypeScript puro)
supabase/         migrations, funções e testes do banco
docs/             este documento e outros
spec/             regras do app atual e casos de teste
tools/            scripts de apoio
```

## 7. Segurança e privacidade (LGPD)

- **Dados tratados:** e-mail, nome, e descrições e valores de despesas (que revelam hábitos). Não guardamos dados de cartão nem de banco.
- **Obrigatório para publicar:** política de privacidade, termos de uso, **exclusão de conta dentro do app** e exportação dos dados do usuário.
- **Técnico:** RLS em todas as tabelas, validação no servidor, nenhuma chave secreta no app, comunicação criptografada, logs sem valores financeiros e backups do banco.
- 💡 Falar com um advogado ou especialista em LGPD antes do lançamento público para revisar política e termos.

## 8. Checklist das lojas (App Store e Google Play)

Conferir contra as **diretrizes vigentes da Apple** no momento da submissão:

- Conta Apple Developer ativa, registro do app e identificador de pacote.
- **App com interface nativa e funcionalidades próprias.** Um site apenas empacotado corre risco de recusa.
- Compras de assinatura configuradas, tela de assinatura com preço, período e renovação, e **Restaurar compras**.
- URL da política de privacidade, URL de suporte, rótulos de privacidade e declaração de criptografia (o app usa HTTPS).
- **Exclusão de conta no app** (se houver criação de conta).
- Conta de demonstração e notas para o revisor.
- Textos e capturas de tela em português. Categoria a escolher (Finanças ou Produtividade) conferindo os requisitos de cada uma.
- **TestFlight** para beta interno e externo antes da submissão.
- ✅ **iOS e Android.** A mesma base Expo serve as duas. Isso soma o checklist do Google Play: conta de desenvolvedor (taxa única), formulário de segurança de dados, e **testes fechados obrigatórios para contas pessoais novas** (confirmar a regra vigente no Play Console).

## 9. Marca

Pesquisa no INPI em **https://busca.inpi.gov.br/**. O próprio INPI diz que é imprescindível fazer o maior número de pesquisas possível nas bases antes de pedir o registro. O exame de registrabilidade é feito **separadamente em cada classe**, então um nome pode estar livre numa classe e ocupado em outra.

Classes da Classificação de Nice (o INPI publica a 13ª edição, 2026) para pesquisar:

| Classe | Para que serve neste produto | Prioridade |
|---|---|---|
| **9** | Software e **aplicativos baixáveis** (o app no iPhone) | Principal |
| **42** | Software como serviço e plataforma online, desenvolvimento de software | Principal |
| **36** | Negócios financeiros e monetários (gestão de despesas, acerto de contas) | Alta |
| **35** | Gestão e administração de negócios | Complementar |

Pesquise as variações: **"Meio a Meio"**, "Meio e Meio", "MeioaMeio", "50/50" e nomes parecidos na pronúncia. Além do INPI, procurar o nome na App Store e no Google Play, em domínios (.com.br e .com) e nos perfis de redes sociais. Se o nome estiver livre, um **procurador de propriedade industrial** pode confirmar a análise e fazer o depósito.

### Nome: DIVIDE

✅ Proposto por você. Funciona nos dois idiomas, mas tem cuidados:

- **Registrabilidade:** "divide" é um verbo comum e descreve o que o app faz (dividir despesas). O INPI tende a tratar nomes **descritivos** como registro fraco ou recusar. Para reforçar, o que protege mais é o **símbolo** (o logo com 5%5) e o **uso de uma grafia própria** no nome da marca. Um procurador deve avaliar isso antes de investir na identidade.
- **Concorrência:** é provável que já existam apps e marcas chamados "Divide", "Dividir" ou parecidos em finanças. **Ainda não pesquisei** (a busca do INPI não abre daqui). Pesquise **DIVIDE** (e **DIVIDI**, **DIVIDIR**) no INPI nas classes **9, 36, 42 e 35**, e na App Store e Google Play.
- **Domínios e redes:** conferir divide.app, divide.com.br e @divide nas redes. Um nome curto assim pode estar ocupado.
- Se ficar inviável, planos B com o mesmo conceito: variações de grafia, ou "Meio a Meio" nos dois idiomas.

### Logomarca

Símbolo de **porcentagem** com um **5 pequeno de cada lado**, lido como 50/50. Todos os conceitos estão em `design/logos-divide/` (SVG 512×512, formato de ícone de app; prévia em `divide-opcoes.png`):

- **A:** 5%5 alinhado, na cor verde-água do app atual.
- **B:** os 5 nos cantos opostos, cada um junto do seu círculo.
- **C:** versão em fundo escuro.

Atenção: os 5 pequenos **somem em tamanho de ícone pequeno** (notificação, lista de apps). O % precisa funcionar sozinho. Os conceitos anteriores (Meio a Meio, Quites, Racha, Acerta) ficam em `design/logos/` como referência.

Links: [lista de Nice 13 (2026) do INPI](https://www.gov.br/inpi/pt-br/servicos/marcas/classificacao-marcas/ListadeNiceNCL132026.pdf), [etapas do pedido de registro](https://www.gov.br/inpi/pt-br/plataforma-integrada-de-atendimento/arquivos/documentos/etapas-para-pedido-de-registro-de-marca.pdf).

## 10. Roadmap

Cada fase só termina quando o critério de pronto for atendido. O app nasce para iPhone e Android.

| Fase | O que entra | Pronto quando |
|---|---|---|
| **0. Fundação** | Este documento aprovado. Nome definido. Repositório e projetos Supabase dev/prod. Pacote `core` em TypeScript passando todos os `golden-vectors` (exceto os 2 de arredondamento, que mudam de propósito) | Testes verdes na CI |
| **1. Banco** | Esquema, RLS, funções `create_expense`/`settle`, limite diário no servidor, login | Testes de RLS provam que um usuário não vê grupo de outro. Limite de 2/dia testado |
| **2. App MVP** | Login, grupos, lançar/editar/excluir, 4 formas de divisão, saldo, acerto, várias moedas, parcelas, offline básico | Você e a Franciely usam por 2 semanas via build interno (EAS) |
| **3. Premium** | Tela de assinatura, compras, plano no servidor, restaurar compras | Compra e restauração funcionando no ambiente de testes da Apple e do Google |
| **3.5. Pix e convites** | Itens 1 e 2 da seção 3.1 | Acerto por Pix e convite por link funcionando com dados de teste |
| **4. Loja** | Busca, resumo, exportação, notificações, acessibilidade, privacidade, exclusão de conta, capturas de tela, TestFlight externo | Aprovado pela revisão da Apple |
| **5. Migração do casal** | Importar os dados do app atual (backup JSON) para o app novo e desligar o PWA | Os dois já usando só o app novo |

## 11. Perguntas em aberto

Respondidas em 14/12/2026: grátis × premium, limite diário, plataformas, login por código de e-mail, convidados, idiomas, preço (revisado depois para R$ 6,99 e R$ 49,99), armazenamento sem custo inicial e migração. Ficam:

1. **Nome DIVIDE:** pesquisar no INPI (classes 9, 36, 42, 35), nas lojas, domínios e redes. Decidir depois do resultado.
2. **Logomarca:** escolher entre A, B e C (seção 9).
3. **Assinatura do grupo:** cada pessoa assina por si, ou uma assinatura cobre o grupo todo?
4. ~~Limite do grátis~~ ✅ decidido em 16/12/2026: 3 por dia.
5. **Google Play:** conferir comissão, pagamento alternativo e o teste fechado exigido de contas novas.
6. **Câmbio gratuito:** confirmar se os termos permitem uso comercial.

## 12. Riscos

- **Revisão da Apple** (interface nativa, assinatura, exclusão de conta). Mitigação: seguir o checklist da seção 8 desde a fase 2.
- **Marca.** Mitigação: pesquisa e orientação de procurador antes de investir em identidade visual.
- **LGPD.** Mitigação: seção 7.
- **Custos de infraestrutura:** o plano grátis do Supabase pausa projetos parados. Produção precisa de plano pago (confirmar o preço atual) e de um provedor de câmbio.
- **Concorrência** forte (Splitwise e outros). Mitigação: diferenciais da seção 1 validados com usuários reais.
- **Esforço de manutenção** para uma pessoa só: manter o núcleo pequeno e bem testado.
- **Fiscal:** definir com um contador como receber da Apple.
