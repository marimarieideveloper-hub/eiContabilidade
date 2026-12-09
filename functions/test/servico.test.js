'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarServico } = require('../src/servico');
const { calcularAssinatura } = require('../src/webhook-assinatura');
const { RepoMemoria } = require('./repo-memoria');
const { PagarFalso } = require('./pagar-falso');
const { DIA_MS } = require('../src/config');

const SEGREDO_WEBHOOK = 'whsec_test_exemplo';
const T0 = 1_760_000_000_000;
const ALUNO = 'uid-aluno-1';

function montar() {
    const repo = new RepoMemoria();
    const pagar = new PagarFalso();
    const relogio = { agora: T0 };
    const logs = [];
    const s = criarServico({
        repo, pagar, webhookSecret: SEGREDO_WEBHOOK,
        agora: () => relogio.agora, log: (n, m, d) => logs.push([n, m, d])
    });
    return { repo, pagar, relogio, s, logs };
}

const pedido = (extra = {}) => ({ uid: ALUNO, planoId: 'mensal', metodo: 'MPESA', telefone: '840000001', ...extra });

let contadorEvento = 0;
function webhook(ctx, { tipo = 'payment.succeeded', reference, id, eventId, tOffset = 0, segredo = SEGREDO_WEBHOOK, corpoExtra = {} }) {
    contadorEvento += 1;
    const corpo = JSON.stringify({ data: { reference, id, ...corpoExtra } });
    const t = Math.floor(ctx.relogio.agora / 1000) + tOffset;
    return {
        rawBody: Buffer.from(corpo),
        cabecalhos: {
            'Pagar-Signature': `t=${t},v1=${calcularAssinatura(segredo, t, corpo)}`,
            'Pagar-Event-Id': eventId || 'evt-' + contadorEvento,
            'Pagar-Event-Type': tipo
        }
    };
}

async function pagamentoCriado(ctx, extra) {
    const r = await ctx.s.criarPagamento(pedido(extra));
    const pg = await ctx.repo.obterPagamento(r.pagamentoId);
    return { r, pg, id: r.pagamentoId };
}

// ---------- Preço e criação ----------

test('o preço vem do backend: valores enviados pelo frontend são ignorados', async () => {
    const ctx = montar();
    await ctx.s.criarPagamento(pedido({ valorMzn: 1, amountMzn: 1, preco: 1, planoId: 'semestral' }));
    const post = ctx.pagar.chamadas.find((c) => c.metodo === 'POST');
    assert.equal(post.corpo.amountMzn, 499);
    assert.equal(post.corpo.method, 'MPESA');
    assert.equal(post.corpo.payerPhone, '840000001');
    assert.match(post.corpo.reference, /^ei-[A-Za-z0-9]+$/);
    assert.ok(post.corpo.title.length >= 5 && post.corpo.title.length <= 120);
});

test('plano desconhecido ou telefone do método errado: nenhuma chamada à Pagar', async () => {
    const ctx = montar();
    await assert.rejects(() => ctx.s.criarPagamento(pedido({ planoId: 'vip' })), { codigo: 'PLANO_INVALIDO' });
    await assert.rejects(() => ctx.s.criarPagamento(pedido({ telefone: '860000001' })), { codigo: 'TELEFONE_METODO_INCOMPATIVEL' });
    await assert.rejects(() => ctx.s.criarPagamento({ ...pedido(), uid: '' }), { codigo: 'NAO_AUTENTICADO' });
    assert.equal(ctx.pagar.chamadas.length, 0);
});

test('a resposta inicial (202/PENDING) não activa nada', async () => {
    const ctx = montar();
    const { r } = await pagamentoCriado(ctx);
    assert.equal(r.estado, 'PENDING');
    assert.equal(ctx.repo.subscricoes.size, 0);
    assert.equal(ctx.repo.utilizadores.size, 0);
});

test('mesmo que a resposta inicial diga PAID, só se activa após a consulta autoritativa', async () => {
    const ctx = montar();
    ctx.pagar.moldarResposta = (p) => ({ ...p, status: 'PAID' });   // POST diz PAID...
    const original = ctx.pagar.get.bind(ctx.pagar);
    ctx.pagar.get = async (c) => { const r = await original(c); return { ...r, status: 'PENDING' }; };  // ...mas a consulta diz PENDING
    const { r } = await pagamentoCriado(ctx);
    assert.notEqual(r.estado, 'PAID');
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('só um pagamento em curso por aluno; depois de terminar pode criar outro', async () => {
    const ctx = montar();
    const { id } = await pagamentoCriado(ctx);
    await assert.rejects(() => ctx.s.criarPagamento(pedido()), (e) => e.codigo === 'PAGAMENTO_EM_CURSO' && e.detalhes.pagamentoId === id);
    ctx.pagar.definirEstado('pay_1', 'FAILED');
    await ctx.s.sincronizarPagamento(id);
    const outro = await ctx.s.criarPagamento(pedido());
    assert.notEqual(outro.pagamentoId, id);
});

test('limite de 5 tentativas por hora; a janela reinicia depois de 1 hora', async () => {
    const ctx = montar();
    for (let i = 1; i <= 5; i++) {
        const r = await ctx.s.criarPagamento(pedido());
        ctx.pagar.definirEstado('pay_' + i, 'CANCELLED');
        await ctx.s.sincronizarPagamento(r.pagamentoId);
    }
    await assert.rejects(() => ctx.s.criarPagamento(pedido()), { codigo: 'DEMASIADAS_TENTATIVAS' });
    ctx.relogio.agora += 61 * 60 * 1000;
    await assert.doesNotReject(() => ctx.s.criarPagamento(pedido()));
});

test('recusa definitiva (400) fecha o pedido e liberta o aluno', async () => {
    const ctx = montar();
    ctx.pagar.proximosPostsFalham = ['http-400'];
    await assert.rejects(() => ctx.s.criarPagamento(pedido()), { codigo: 'PAGAMENTO_RECUSADO' });
    const [pg] = [...ctx.repo.pagamentos.values()];
    assert.equal(pg.estado, 'REJEITADO');
    await assert.doesNotReject(() => ctx.s.criarPagamento(pedido()));
});

// ---------- Webhook: activação ----------

test('webhook válido + consulta PAID: activa 30 dias, marca plano pago, guarda recibo', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    const r = await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference, id: 'pay_1' }));
    assert.equal(r.resultado, 'ok');

    const depois = await ctx.repo.obterPagamento(id);
    assert.equal(depois.estado, 'PAID');
    assert.equal(depois.recibo.numero, 'R-pay_1');
    const sub = ctx.repo.subscricoes.get(ALUNO);
    assert.equal(sub.activa, true);
    assert.equal(sub.expiraEm, T0 + 30 * DIA_MS);
    assert.equal(ctx.repo.utilizadores.get(ALUNO).plano, 'pago');
    assert.equal(ctx.repo.estados.get(ALUNO).abertoId, null);
});

test('duração: semestral 180 dias', async () => {
    for (const [planoId, dias] of [['semestral', 180]]) {
        const ctx = montar();
        const { pg } = await pagamentoCriado(ctx, { planoId });
        ctx.pagar.definirEstado('pay_1', 'PAID');
        await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
        assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, T0 + dias * DIA_MS);
    }
});

test('assinatura falsa: 401, sem efeitos e sem sequer ler o corpo', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    const w = webhook(ctx, { reference: pg.reference, segredo: 'segredo-errado' });
    await assert.rejects(() => ctx.s.processarWebhook(w), { codigo: 'ASSINATURA_INVALIDA', http: 401 });
    assert.equal(ctx.repo.eventos.size, 0);
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('timestamp expirado: 401 e sem efeitos', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await assert.rejects(() => ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference, tOffset: -400 })), { http: 401 });
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('corpo adulterado depois de assinado é rejeitado', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    const w = webhook(ctx, { reference: pg.reference });
    w.rawBody = Buffer.from(w.rawBody.toString().replace('ei-', 'ei-X'));
    await assert.rejects(() => ctx.s.processarWebhook(w), { http: 401 });
});

test('evento duplicado: segunda entrega não repete efeitos', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    const w = webhook(ctx, { reference: pg.reference, eventId: 'evt-fixo' });
    assert.equal((await ctx.s.processarWebhook(w)).resultado, 'ok');
    const expira = ctx.repo.subscricoes.get(ALUNO).expiraEm;
    assert.equal((await ctx.s.processarWebhook(w)).resultado, 'duplicado');
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, expira);
    assert.equal(ctx.repo.eventos.size, 1);
});

test('concorrência: o mesmo evento entregue duas vezes em simultâneo activa uma só vez', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    const w = webhook(ctx, { reference: pg.reference, eventId: 'evt-par' });
    const resultados = await Promise.all([ctx.s.processarWebhook(w), ctx.s.processarWebhook(w)]);
    assert.deepEqual(resultados.map((r) => r.resultado).sort(), ['duplicado', 'ok']);
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, T0 + 30 * DIA_MS);
});

test('concorrência: eventos diferentes para o mesmo pagamento não somam dias duas vezes', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await Promise.all([
        ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference, eventId: 'evt-a' })),
        ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference, eventId: 'evt-b' })),
        ctx.s.reconciliar()
    ]);
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, T0 + 30 * DIA_MS);
});

test('webhook "succeeded" mas a Pagar ainda diz PENDING/PROCESSING: não activa', async () => {
    for (const estado of ['PENDING', 'PROCESSING', 'RECONCILIATION_REQUIRED']) {
        const ctx = montar();
        const { pg, id } = await pagamentoCriado(ctx);
        ctx.pagar.definirEstado('pay_1', estado);
        await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
        assert.equal(ctx.repo.subscricoes.size, 0, estado);
        assert.equal((await ctx.repo.obterPagamento(id)).estado, estado);
    }
});

test('valor divergente na consulta: não activa e marca DIVERGENTE', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    ctx.pagar.porId.get('pay_1').amountMzn = 20;
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    assert.equal(ctx.repo.subscricoes.size, 0);
    const depois = await ctx.repo.obterPagamento(id);
    assert.equal(depois.estado, 'DIVERGENTE');
    assert.equal(depois.divergencia, 'VALOR');
});

test('referência ou ID divergentes: não activa', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    ctx.pagar.porId.get('pay_1').reference = 'ei-OUTRO';
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    assert.equal(ctx.repo.subscricoes.size, 0);
    assert.equal((await ctx.repo.obterPagamento(id)).divergencia, 'REFERENCIA');
});

test('falha fechada: se faltar um campo na resposta da Pagar, nada é activado', async () => {
    for (const campo of ['amountMzn', 'reference', 'id']) {
        const ctx = montar();
        const { pg } = await pagamentoCriado(ctx);
        ctx.pagar.definirEstado('pay_1', 'PAID');
        ctx.pagar.moldarResposta = (p) => { const c = { ...p }; delete c[campo]; return c; };
        await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
        assert.equal(ctx.repo.subscricoes.size, 0, 'sem ' + campo);
    }
});

test('webhook de pedido desconhecido: guarda o evento, responde ok e não activa', async () => {
    const ctx = montar();
    const r = await ctx.s.processarWebhook(webhook(ctx, { reference: 'ei-NAOEXISTE' }));
    assert.equal(r.resultado, 'ok');
    assert.equal([...ctx.repo.eventos.values()][0].resultado, 'sem_pedido');
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('webhook.test e tipos que não são de pagamento não têm efeitos', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    assert.equal((await ctx.s.processarWebhook(webhook(ctx, { tipo: 'webhook.test', reference: pg.reference }))).resultado, 'teste');
    await ctx.s.processarWebhook(webhook(ctx, { tipo: 'payout.succeeded', reference: pg.reference }));
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('repetição após FAILED usa a mesma referência, nova chave e impede duplicação concorrente', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);

    ctx.pagar.definirEstado('pay_1', 'FAILED');
    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.failed', reference: pg.reference, id: 'pay_1'
    }));

    const antes = await ctx.repo.obterPagamento(id);
    assert.equal(antes.estado, 'FAILED');
    assert.equal(antes.retryAllowed, true);

    const resultados = await Promise.allSettled([
        ctx.s.repetirPagamento({ uid: ALUNO, pagamentoId: id }),
        ctx.s.repetirPagamento({ uid: ALUNO, pagamentoId: id })
    ]);

    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(resultados.filter(r => r.status === 'rejected').length, 1);

    const depois = await ctx.repo.obterPagamento(id);
    const posts = ctx.pagar.chamadas.filter(c => c.metodo === 'POST');

    assert.equal(posts.length, 2);
    assert.equal(posts[0].corpo.reference, posts[1].corpo.reference);
    assert.equal(posts[0].chave === posts[1].chave, false);
    assert.deepEqual(depois.pagarIds, ['pay_1', 'pay_2']);
    assert.equal(depois.pagarId, 'pay_2');
    assert.equal(depois.estado, 'PENDING');
    assert.equal(depois.retryAllowed, false);
});
test('webhook FAILED de tentativa antiga não altera a tentativa actual', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);

    ctx.pagar.definirEstado('pay_1', 'FAILED');
    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.failed', reference: pg.reference, id: 'pay_1', eventId: 'evt-falha-inicial'
    }));

    await ctx.s.repetirPagamento({ uid: ALUNO, pagamentoId: id });

    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.failed', reference: pg.reference, id: 'pay_1', eventId: 'evt-falha-atrasado'
    }));

    const depois = await ctx.repo.obterPagamento(id);
    assert.equal(depois.estado, 'PENDING');
    assert.equal(depois.pagarId, 'pay_2');
    assert.equal(depois.retryAllowed, false);
    assert.equal(ctx.repo.estados.get(ALUNO).abertoId, id);
});

test('PAID de tentativa antiga é consultado e activa a subscrição uma só vez', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);

    ctx.pagar.definirEstado('pay_1', 'FAILED');
    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.failed', reference: pg.reference, id: 'pay_1', eventId: 'evt-falha-antes-retry'
    }));

    await ctx.s.repetirPagamento({ uid: ALUNO, pagamentoId: id });

    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.succeeded', reference: pg.reference, id: 'pay_1', eventId: 'evt-pago-atrasado'
    }));

    assert.ok(ctx.pagar.chamadas.some(c => c.metodo === 'GET' && c.caminho.endsWith('/pay_1')));
    assert.equal(ctx.repo.subscricoes.get(ALUNO).activa, true);
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, T0 + 30 * DIA_MS);

    const expira = ctx.repo.subscricoes.get(ALUNO).expiraEm;
    await ctx.s.processarWebhook(webhook(ctx, {
        tipo: 'payment.succeeded', reference: pg.reference, id: 'pay_1', eventId: 'evt-pago-atrasado-2'
    }));
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, expira);
});
test('webhook.failed: marca FAILED, liberta o aluno e não activa', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'FAILED');
    await ctx.s.processarWebhook(webhook(ctx, { tipo: 'payment.failed', reference: pg.reference }));
    assert.equal((await ctx.repo.obterPagamento(id)).estado, 'FAILED');
    assert.equal(ctx.repo.estados.get(ALUNO).abertoId, null);
    assert.equal(ctx.repo.subscricoes.size, 0);
});

test('confirmação positiva tardia (depois de CANCELLED) é processada uma só vez', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'CANCELLED');
    await ctx.s.sincronizarPagamento(id);
    assert.equal((await ctx.repo.obterPagamento(id)).estado, 'CANCELLED');
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    await ctx.s.sincronizarPagamento(id);
    assert.equal((await ctx.repo.obterPagamento(id)).estado, 'PAID');
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, T0 + 30 * DIA_MS);
});

test('um pagamento PAID nunca regride por eventos ou consultas tardias', async () => {
    const ctx = montar();
    const { pg, id } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    const expira = ctx.repo.subscricoes.get(ALUNO).expiraEm;

    ctx.pagar.definirEstado('pay_1', 'FAILED');          // evento "failed" atrasado / fora de ordem
    await ctx.s.processarWebhook(webhook(ctx, { tipo: 'payment.failed', reference: pg.reference }));
    await ctx.s.sincronizarPagamento(id);
    assert.equal((await ctx.repo.obterPagamento(id)).estado, 'PAID');
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, expira);
    assert.equal(ctx.repo.subscricoes.get(ALUNO).activa, true);
});

// ---------- Subscrição: renovação e expiração ----------

test('renovar com a subscrição activa soma ao fim da validade actual', async () => {
    const ctx = montar();
    let { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    const primeira = ctx.repo.subscricoes.get(ALUNO).expiraEm;

    ctx.relogio.agora += 20 * DIA_MS;                  // faltam 10 dias
    ({ pg } = await pagamentoCriado(ctx, { planoId: 'semestral' }));
    ctx.pagar.definirEstado('pay_2', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, primeira + 180 * DIA_MS);
});

test('renovar depois de expirar conta a partir de agora', async () => {
    const ctx = montar();
    let { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));

    ctx.relogio.agora += 100 * DIA_MS;
    ({ pg } = await pagamentoCriado(ctx));
    ctx.pagar.definirEstado('pay_2', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));
    assert.equal(ctx.repo.subscricoes.get(ALUNO).expiraEm, ctx.relogio.agora + 30 * DIA_MS);
});

test('expiração: vencidas passam a gratuito; renovadas entretanto não', async () => {
    const ctx = montar();
    const { pg } = await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.processarWebhook(webhook(ctx, { reference: pg.reference }));

    ctx.relogio.agora += 29 * DIA_MS;
    assert.deepEqual(await ctx.s.expirarSubscricoes(), { expiradas: 0 });
    assert.equal(ctx.repo.utilizadores.get(ALUNO).plano, 'pago');

    ctx.relogio.agora += 2 * DIA_MS;
    assert.deepEqual(await ctx.s.expirarSubscricoes(), { expiradas: 1 });
    assert.equal(ctx.repo.subscricoes.get(ALUNO).activa, false);
    assert.equal(ctx.repo.utilizadores.get(ALUNO).plano, 'gratuito');
    assert.deepEqual(await ctx.s.expirarSubscricoes(), { expiradas: 0 });   // não repete
});

test('expiracao: repeticao da transaccao nao duplica a contagem', async () => {
    const ctx = montar();

    ctx.repo.subscricoes.set(ALUNO, {
        activa: true,
        expiraEm: T0 - 1000
    });
    ctx.repo.utilizadores.set(ALUNO, { plano: 'pago' });

    const transaccaoOriginal = ctx.repo.transaccao.bind(ctx.repo);
    let execucoesCallback = 0;

    ctx.repo.transaccao = async (fn) => {
        const txDescartada = {
            obterSubscricao: async (uid) =>
                structuredClone(ctx.repo.subscricoes.get(uid) || null),
            guardarSubscricao() {},
            marcarUtilizadorPlano() {}
        };

        execucoesCallback += 1;
        const resultadoDescartado = await fn(txDescartada);
        assert.equal(resultadoDescartado, true);

        return transaccaoOriginal(async (tx) => {
            execucoesCallback += 1;
            return fn(tx);
        });
    };

    const resultado = await ctx.s.expirarSubscricoes();

    assert.equal(execucoesCallback, 2);
    assert.deepEqual(resultado, { expiradas: 1 });
    assert.equal(ctx.repo.subscricoes.get(ALUNO).activa, false);
    assert.equal(ctx.repo.utilizadores.get(ALUNO).plano, 'gratuito');
});

// ---------- Resposta perdida, repetição e reconciliação ----------

test('resposta perdida: não cria outra operação; reconciliador recupera por reference', async () => {
    const ctx = montar();
    ctx.pagar.proximosPostsFalham = ['resposta-perdida'];
    const r = await ctx.s.criarPagamento(pedido());
    assert.equal(r.estado, 'PENDING');
    assert.equal((await ctx.repo.obterPagamento(r.pagamentoId)).envioIncerto, true);
    assert.equal(ctx.pagar.porId.size, 1);               // a Pagar chegou a criar a operação

    ctx.relogio.agora += 60 * 1000;
    await ctx.s.reconciliar();
    const pg = await ctx.repo.obterPagamento(r.pagamentoId);
    assert.equal(pg.pagarId, 'pay_1');
    assert.equal(ctx.pagar.porId.size, 1);               // continua a ser uma só
    assert.equal(ctx.pagar.chamadas.filter((c) => c.metodo === 'POST').length, 1);
});

test('falha de rede antes de chegar à Pagar: reenvia com a MESMA key e o MESMO body', async () => {
    const ctx = montar();
    ctx.pagar.proximosPostsFalham = ['rede'];
    const r = await ctx.s.criarPagamento(pedido());
    ctx.relogio.agora += 60 * 1000;
    await ctx.s.reconciliar();
    const posts = ctx.pagar.chamadas.filter((c) => c.metodo === 'POST');
    assert.equal(posts.length, 2);
    assert.equal(posts[0].chave, posts[1].chave);
    assert.deepEqual(posts[0].corpo, posts[1].corpo);
    assert.equal(ctx.pagar.porId.size, 1);
    assert.equal((await ctx.repo.obterPagamento(r.pagamentoId)).pagarId, 'pay_1');
});

test('erro 5xx também conta como incerto', async () => {
    const ctx = montar();
    ctx.pagar.proximosPostsFalham = ['http-500'];
    const r = await ctx.s.criarPagamento(pedido());
    assert.equal(r.estado, 'PENDING');
    assert.equal((await ctx.repo.obterPagamento(r.pagamentoId)).envioIncerto, true);
});

test('reconciliador: pendente que passou a PAID é activado; recentes são deixados em paz', async () => {
    const ctx = montar();
    await pagamentoCriado(ctx);
    ctx.pagar.definirEstado('pay_1', 'PAID');
    await ctx.s.reconciliar();                           // acabou de ser criado (< 20 s): não mexe
    assert.equal(ctx.repo.subscricoes.size, 0);
    ctx.relogio.agora += 30 * 1000;
    await ctx.s.reconciliar();
    assert.equal(ctx.repo.subscricoes.get(ALUNO).activa, true);
});

// ---------- Consulta do aluno ----------

test('verificarPagamento: só o dono; limitado a uma consulta de 15 em 15 s', async () => {
    const ctx = montar();
    const { id } = await pagamentoCriado(ctx);
    await assert.rejects(() => ctx.s.verificarPagamento({ uid: 'outro-aluno', pagamentoId: id }), { codigo: 'PAGAMENTO_NAO_ENCONTRADO' });

    ctx.pagar.chamadas.length = 0;
    await ctx.s.verificarPagamento({ uid: ALUNO, pagamentoId: id });
    await ctx.s.verificarPagamento({ uid: ALUNO, pagamentoId: id });
    assert.equal(ctx.pagar.chamadas.filter((c) => c.metodo === 'GET').length, 1);

    ctx.relogio.agora += 16 * 1000;
    ctx.pagar.definirEstado('pay_1', 'PAID');
    const r = await ctx.s.verificarPagamento({ uid: ALUNO, pagamentoId: id });
    assert.equal(r.estado, 'PAID');
});

test('a vista pública não expõe telefone, chave de idempotência nem dados internos', async () => {
    const ctx = montar();
    const { r } = await pagamentoCriado(ctx);
    assert.deepEqual(Object.keys(r).sort(), ['estado', 'mensagem', 'metodo', 'pagamentoId', 'plano', 'podeTentarNovamente', 'valorMzn']);
    assert.equal(JSON.stringify(r).includes('840000001'), false);
});

test('os registos não vão para o log com telefone completo', async () => {
    const ctx = montar();
    ctx.pagar.proximosPostsFalham = ['http-400'];
    await assert.rejects(() => ctx.s.criarPagamento(pedido()));
    assert.ok(ctx.logs.length > 0);
    assert.equal(JSON.stringify(ctx.logs).includes('840000001'), false);
});

test('listarPlanos devolve só os planos mensal e semestral', () => {
    const { s } = montar();
    assert.deepEqual(s.listarPlanos().map((p) => [p.id, p.valorMzn, p.dias]),
        [['mensal', 99, 30], ['semestral', 499, 180]]);
});
