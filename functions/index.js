'use strict';

// Pontos de entrada do backend (Firebase Cloud Functions v2).
//
//  - criarPagamento ........ chamada pelo site (aluno autenticado): inicia um pagamento
//  - verificarPagamento .... chamada pelo site: "verificar agora" (limitada)
//  - listarPlanos .......... chamada pelo site: planos e preÃ§os (sÃ³ leitura)
//  - pagarWebhook .......... chamado PELA PAGAR (HTTP pÃºblico, validado por assinatura)
//  - reconciliarPagamentos . agendada: consulta pedidos pendentes
//  - expirarSubscricoes .... agendada: fecha subscriÃ§Ãµes vencidas
//
// Segredos (nunca no Git): PAGAR_API_KEY, PAGAR_SIGNING_SECRET, PAGAR_WEBHOOK_SECRET.

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');

const { criarServico } = require('./src/servico');
const { criarClientePagar } = require('./src/pagar-cliente');
const { criarRepoFirestore } = require('./src/repo-firestore');
const { ErroNegocio } = require('./src/erros');

initializeApp();

const REGIAO = 'africa-south1';
const REGIAO_AGENDAMENTOS = 'me-central1';   // Joanesburgo (a mesma regiÃ£o do Firestore)

const PAGAR_API_KEY = defineSecret('PAGAR_API_KEY');
const PAGAR_SIGNING_SECRET = defineSecret('PAGAR_SIGNING_SECRET');
const PAGAR_WEBHOOK_SECRET = defineSecret('PAGAR_WEBHOOK_SECRET');
const CONTEUDOS_PREMIUM_KEY = defineSecret('CONTEUDOS_PREMIUM_KEY');
const PAGAR_API_BASE_URL = defineString('PAGAR_API_BASE_URL', { default: 'https://api.pagar.co.mz/api/v1' });

const SEGREDOS_API = [PAGAR_API_KEY, PAGAR_SIGNING_SECRET, PAGAR_WEBHOOK_SECRET];

function log(nivel, mensagem, dados) {
    // Nunca registar chaves, assinaturas, corpo bruto do webhook nem telefones completos.
    (logger[nivel] || logger.info)(mensagem, dados || {});
}

function servico() {
    return criarServico({
        repo: criarRepoFirestore(getFirestore()),
        pagar: criarClientePagar({
            baseUrl: PAGAR_API_BASE_URL.value(),
            apiKey: PAGAR_API_KEY.value(),
            signingSecret: PAGAR_SIGNING_SECRET.value()
        }),
        webhookSecret: PAGAR_WEBHOOK_SECRET.value(),
        log
    });
}

const CODIGOS_HTTPS = {
    400: 'invalid-argument', 401: 'unauthenticated', 404: 'not-found',
    409: 'already-exists', 429: 'resource-exhausted', 502: 'unavailable'
};

function paraHttpsError(e) {
    if (e instanceof ErroNegocio) {
        return new HttpsError(CODIGOS_HTTPS[e.http] || 'failed-precondition', e.message,
            { codigo: e.codigo, ...(e.detalhes || {}) });
    }
    logger.error('Erro inesperado', { mensagem: e && e.message });
    return new HttpsError('internal', 'Ocorreu um erro. Tenta novamente.');
}

function exigirSessao(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Inicia sessÃ£o para continuar.');
    return request.auth.uid;
}

exports.criarPagamento = onCall({ region: REGIAO, secrets: SEGREDOS_API }, async (request) => {
    const uid = exigirSessao(request);
    const d = request.data || {};
    try {
        // SÃ³ estes trÃªs campos sÃ£o lidos. Qualquer valor/preÃ§o enviado pelo site Ã© ignorado.
        return await servico().criarPagamento({ uid, planoId: d.planoId, metodo: d.metodo, telefone: d.telefone });
    } catch (e) { throw paraHttpsError(e); }
});

exports.verificarPagamento = onCall({ region: REGIAO, secrets: SEGREDOS_API }, async (request) => {
    const uid = exigirSessao(request);
    try {
        return await servico().verificarPagamento({ uid, pagamentoId: String((request.data || {}).pagamentoId || '') });
    } catch (e) { throw paraHttpsError(e); }
});

exports.listarPlanos = onCall({ region: REGIAO }, async () => {
    const { PLANOS } = require('./src/config');
    return Object.values(PLANOS).map((p) => ({ id: p.id, nome: p.nome, valorMzn: p.valorMzn, dias: p.dias }));
});

exports.pagarWebhook = onRequest({ region: REGIAO, secrets: SEGREDOS_API }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).send('MÃ©todo nÃ£o permitido'); return; }
    try {
        // req.rawBody = bytes exactos recebidos (a assinatura Ã© calculada sobre eles)
        const r = await servico().processarWebhook({ rawBody: req.rawBody, cabecalhos: req.headers });
        res.status(200).json({ ok: true, resultado: r.resultado });
    } catch (e) {
        if (e instanceof ErroNegocio) { res.status(e.http).json({ ok: false, codigo: e.codigo }); return; }
        logger.error('Webhook falhou', { mensagem: e && e.message });
        res.status(500).json({ ok: false });   // 5xx: a Pagar pode repetir; o eventId evita efeitos duplicados
    }
});

exports.reconciliarPagamentos = onSchedule(
    { region: REGIAO_AGENDAMENTOS, schedule: 'every 5 minutes', timeZone: 'Africa/Maputo', secrets: SEGREDOS_API },
    async () => { logger.info('ReconciliaÃ§Ã£o', await servico().reconciliar()); }
);

exports.expirarSubscricoes = onSchedule(
    { region: REGIAO_AGENDAMENTOS, schedule: 'every day 03:00', timeZone: 'Africa/Maputo' },
    async () => {
        const s = criarServico({
            repo: criarRepoFirestore(getFirestore()),
            pagar: { get: async () => { throw new Error('nÃ£o usado'); }, post: async () => { throw new Error('nÃ£o usado'); } },
            webhookSecret: '',
            log
        });
        logger.info('ExpiraÃ§Ã£o', await s.expirarSubscricoes());
    }
);



// Entrega conteúdo Premium apenas a uma conta com subscrição activa e não expirada.
const { carregarConteudosPremium } = require('./src/conteudos-premium');
exports.obterConteudoPremium = onCall({ region: REGIAO, secrets: [CONTEUDOS_PREMIUM_KEY] }, async (request) => {
    const uid = exigirSessao(request);
    const chave = String((request.data || {}).chave || '');
    const snap = await getFirestore().collection('subscricoes').doc(uid).get();
    const sub = snap.exists ? snap.data() : null;
    const expiraEm = sub && sub.expiraEm;
    const expiraMs = expiraEm && typeof expiraEm.toMillis === 'function' ? expiraEm.toMillis() : Number(expiraEm || 0);
    if (!sub || sub.activa !== true || !Number.isFinite(expiraMs) || expiraMs <= Date.now()) {
        throw new HttpsError('permission-denied', 'Este conteúdo é exclusivo do plano Premium. Consulta os planos disponíveis.');
    }
    let conteudos;
    try { conteudos = carregarConteudosPremium(CONTEUDOS_PREMIUM_KEY.value()); }
    catch (erro) { logger.error('Conteúdos Premium indisponíveis: chave não configurada ou dados inválidos.'); throw new HttpsError('internal', 'Conteúdo temporariamente indisponível.'); }
    if (!Object.prototype.hasOwnProperty.call(conteudos, chave)) {
        throw new HttpsError('not-found', 'Conteúdo não encontrado.');
    }
    return { html: conteudos[chave] };
});
