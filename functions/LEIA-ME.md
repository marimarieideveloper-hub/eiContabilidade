# Backend de pagamentos (Pagar API) — eiContabilidade

Fase 1: backend + testes locais. Fase 2: páginas do site (planos e histórico). **Nada disto está publicado.**
Região das funções: `africa-south1` (Joanesburgo). Planos activos: mensal e semestral.

### Site (fase 2)

| Ficheiro | Para quê |
|---|---|
| `pagamentos-config.js` | **interruptor** `PAGAMENTOS_ACTIVOS` (começa em `false`) e região das funções |
| `planos.html` + `planos.js` | escolher plano, método e telefone; acompanhar o pagamento (escuta o Firestore, sem consultar a Pagar) |
| `conta-pagamentos.js` | subscrição e histórico na página da conta |
| `firebase-funcoes.js` | liga o site às funções (`criarPagamento`, `verificarPagamento`, `listarPlanos`) |

Com `PAGAMENTOS_ACTIVOS = false` a página de planos mostra só os preços (botões desactivados) e a conta não mostra histórico.
**Só mudar para `true` depois de:** publicar as funções (plano Blaze), publicar `firestore.rules` e semear/validar em TEST.
O site só envia `planoId`, `metodo` e `telefone`; o preço vem sempre do backend.

Segue exclusivamente o guia oficial: https://pagar.co.mz/docs/ai-integration.md

## O que faz

| Função | Quem chama | Para quê |
|---|---|---|
| `criarPagamento` | o site (aluno com sessão) | inicia um pagamento M-Pesa / e-Mola de um plano |
| `verificarPagamento` | o site | "verificar agora" (no máx. 1 consulta / 15 s) |
| `listarPlanos` | o site | planos e preços (só leitura) |
| `pagarWebhook` | **a Pagar** | recebe resultados finais (assinatura validada) |
| `reconciliarPagamentos` | agendada, 5 em 5 min | consulta pedidos pendentes (`GET /payments/...`) |
| `expirarSubscricoes` | agendada, diária 03:00 | fecha subscrições vencidas |

Planos (em `src/config.js`, **única fonte de preços**): Mensal 99 MT/30 dias e Semestral 499 MT/180 dias (o plano anual está desactivado por agora).
O site só envia `planoId`, `metodo` e `telefone`. Qualquer valor enviado é ignorado.

## Regras de segurança implementadas

- Nada é activado com a resposta inicial (HTTP 202) nem só com o conteúdo do webhook: depois de validar a
  assinatura, o backend faz uma consulta `GET /payments/...` e só activa se vier `PAID` com id, reference e valor iguais ao registo local.
- Webhook: corpo bruto, HMAC-SHA256 de `t.corpo`, tolerância 300 s, comparação em tempo constante, `eventId` único.
- POST à Pagar: HMAC `timestamp\nnonce\nMETHOD\npathname\nsha256(body)`, `Idempotency-Key` estável por pedido;
  repetições usam a mesma key e o mesmo body, com timestamp e nonce novos.
- Um aluno só tem um pagamento em curso, e no máximo 5 tentativas por hora.
- Segredos só em variáveis/segredos do Firebase. Nunca no Git, no site, em logs ou em mensagens de erro.

## Colecções do Firestore

| Colecção | Conteúdo | Escreve | Lê |
|---|---|---|---|
| `utilizadores` (já existia) | perfil; `plano` = `gratuito` / `pago` | aluno (menos `plano`) e backend | o próprio aluno |
| `pagamentos` | histórico e estado de cada pedido | só backend | o próprio aluno |
| `subscricoes/{uid}` | `planoId`, `activa`, `expiraEm` | só backend | o próprio aluno |
| `eventosWebhook` | `eventId` único (deduplicação) | só backend | ninguém |
| `estadoPagamentoAluno/{uid}` | bloqueio de pagamento em curso, limite/hora | só backend | ninguém |

## Testes

```
cd functions
npm install
npm test        # 59 testes, sem rede e sem dinheiro
npm run lint    # verificação de sintaxe
```

Cobrem: valores 19 / 20 / 40000 / 40001 / decimais; telefone válido e do método errado; HMAC (recalculado de forma
independente); idempotência e repetição; webhook válido, falso, expirado, adulterado e duplicado; concorrência;
resposta perdida; renovação e expiração; segredos ausentes do código do site.

**Não cobertos aqui (precisam do emulador do Firebase, no teu computador):**
1. o adaptador `src/repo-firestore.js`;
2. as regras de `firestore.rules`.

## Pontos a confirmar com respostas REAIS da Pagar em TEST

O guia não mostra exemplos completos de resposta. `normalizarPagamento()` em `src/pagar-cliente.js` assume
os campos `id`, `reference`, `amountMzn`, `status`, `retryAllowed`, `safeMessage`, `receipt.number`, `receipt.url`
(dentro de `payment` ou na raiz). Se faltar algum, o backend **não activa nada** (falha fechada).
Confirmar com o primeiro pagamento de teste e com o evento `webhook.test`.

## Testar no teu computador (emulador)

Precisas de Node 20+, Java e `npm i -g firebase-tools`.

1. `cp functions/.secret.local.example functions/.secret.local` e preenche com as chaves **de TESTE**.
2. `firebase emulators:start --only functions,firestore`
3. Números de teste da Pagar (guia, secção 15): M-Pesa sucesso `840000001`, falha `840000002`, processamento `840000003`;
   e-Mola sucesso `860000001` / `880000001`, falha `860000002` / `880000002`, processamento `860000003` / `880000003`.

Verificações manuais das regras (emulador): um aluno **não** consegue escrever em `pagamentos`, `subscricoes`,
`eventosWebhook` nem `estadoPagamentoAluno`; **não** consegue ler pagamentos de outro aluno; **não** consegue mudar o seu `plano`.

## Publicar (só com autorização explícita)

Exige o plano Blaze do Firebase. **Não executar sem autorização.**

```
firebase functions:secrets:set PAGAR_API_KEY
firebase functions:secrets:set PAGAR_SIGNING_SECRET
firebase functions:secrets:set PAGAR_WEBHOOK_SECRET
firebase deploy --only functions,firestore
```

Depois do deploy: registar o URL de `pagarWebhook` no painel da Pagar (passo Webhook) e guardar o segredo `whsec_...`.

## Passagem para LIVE

Só depois de concluir KYC e aprovação na Pagar: trocar as chaves e o segredo do webhook, não copiar dados de TEST,
fazer uma transacção real de baixo valor e verificar pedido, webhook, carteira e reconciliação.


## Conteúdos Premium protegidos

As resoluções Premium são guardadas cifradas em `src/conteudos-premium.enc.json`. A chave AES-256-GCM **não está no repositório**.
Antes de publicar `obterConteudoPremium`, cria o segredo `CONTEUDOS_PREMIUM_KEY` no Firebase Secret Manager com a chave entregue separadamente. A função só desencripta os conteúdos depois de confirmar no Firestore uma subscrição activa e ainda válida.
