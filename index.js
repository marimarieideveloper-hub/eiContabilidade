'use strict';

// Pontos de entrada do backend (Firebase Cloud Functions v2).
//
//  - criarPagamento ........ chamada pelo site (aluno autenticado): inicia um pagamento
//  - verificarPagamento .... chamada pelo site: "verificar agora" (limitada)
//  - listarPlanos .......... chamada pelo site: planos e preços (só leitura)
//  - pagarWebhook .......... chamado PELA PAGAR (HTTP público, validado por assinatura)
//  - reconciliarPagamentos . agendada: consulta pedidos pendentes
//  - expirarSubscricoes .... agendada: fecha subscrições vencidas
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

const REGIAO = 'africa-south1';   // Joanesburgo (a mesma região do Firestore)

const PAGAR_API_KEY = defineSecret('PAGAR_API_KEY');
const PAGAR_SIGNING_SECRET = defineSecret('PAGAR_SIGNING_SECRET');
const PAGAR_WEBHOOK_SECRET = defineSecret('PAGAR_WEBHOOK_SECRET');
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
    if (!request.auth) throw new HttpsError('unauthenticated', 'Inicia sessão para continuar.');
    return request.auth.uid;
}

exports.criarPagamento = onCall({ region: REGIAO, secrets: SEGREDOS_API }, async (request) => {
    const uid = exigirSessao(request);
    const d = request.data || {};
    try {
        // Só estes três campos são lidos. Qualquer valor/preço enviado pelo site é ignorado.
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
    if (req.method !== 'POST') { res.status(405).send('Método não permitido'); return; }
    try {
        // req.rawBody = bytes exactos recebidos (a assinatura é calculada sobre eles)
        const r = await servico().processarWebhook({ rawBody: req.rawBody, cabecalhos: req.headers });
        res.status(200).json({ ok: true, resultado: r.resultado });
    } catch (e) {
        if (e instanceof ErroNegocio) { res.status(e.http).json({ ok: false, codigo: e.codigo }); return; }
        logger.error('Webhook falhou', { mensagem: e && e.message });
        res.status(500).json({ ok: false });   // 5xx: a Pagar pode repetir; o eventId evita efeitos duplicados
    }
});

exports.reconciliarPagamentos = onSchedule(
    { region: REGIAO, schedule: 'every 5 minutes', timeZone: 'Africa/Maputo', secrets: SEGREDOS_API },
    async () => { logger.info('Reconciliação', await servico().reconciliar()); }
);

exports.expirarSubscricoes = onSchedule(
    { region: REGIAO, schedule: 'every day 03:00', timeZone: 'Africa/Maputo' },
    async () => {
        const s = criarServico({
            repo: criarRepoFirestore(getFirestore()),
            pagar: { get: async () => { throw new Error('não usado'); }, post: async () => { throw new Error('não usado'); } },
            webhookSecret: '',
            log
        });
        logger.info('Expiração', await s.expirarSubscricoes());
    }
);
