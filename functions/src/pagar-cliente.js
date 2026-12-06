'use strict';

// Cliente da Pagar API, conforme https://pagar.co.mz/docs/ai-integration.md (secção 6).
// Só corre no backend. Nada aqui é enviado ao browser.

const crypto = require('node:crypto');
const { ErroPagar } = require('./erros');

function sha256Hex(texto) {
    return crypto.createHash('sha256').update(texto).digest('hex');
}

// canonical = timestamp \n nonce \n METHOD \n pathname \n sha256(rawBody)
function assinar({ segredo, timestamp, nonce, metodo, pathname, rawBody }) {
    const canonical = [timestamp, nonce, metodo.toUpperCase(), pathname, sha256Hex(rawBody)].join('\n');
    return crypto.createHmac('sha256', segredo).update(canonical).digest('hex');
}

async function lerJson(resposta) {
    try { return await resposta.json(); } catch (e) { return {}; }
}

function converterRetryAfter(resposta) {
    const v = resposta.headers && resposta.headers.get && resposta.headers.get('retry-after');
    const s = Number(v);
    return Number.isFinite(s) && s > 0 ? s * 1000 : undefined;
}

async function tratarResposta(resposta) {
    const dados = await lerJson(resposta);
    if (resposta.ok) return dados;

    const status = resposta.status;
    throw new ErroPagar(dados.message || 'Pedido à Pagar falhou', {
        status,
        codigo: dados.error || 'PAGAR_ERRO',
        requestId: dados.requestId,
        // 5xx = resultado incerto. 429 também se repete, mas depois do Retry-After.
        incerto: status >= 500,
        retryAfterMs: status === 429 ? converterRetryAfter(resposta) : undefined
    });
}

function criarClientePagar({
    baseUrl, apiKey, signingSecret,
    fetchImpl = globalThis.fetch,
    agora = () => Date.now(),
    aleatorio = (n) => crypto.randomBytes(n)
}) {
    if (!baseUrl || !apiKey || !signingSecret) {
        throw new Error('Configuração da Pagar incompleta (baseUrl, apiKey, signingSecret).');
    }

    async function get(caminho) {
        let resposta;
        try {
            resposta = await fetchImpl(baseUrl + caminho, { headers: { Authorization: 'Bearer ' + apiKey } });
        } catch (e) {
            throw new ErroPagar('Sem resposta da Pagar', { incerto: true, codigo: 'REDE' });
        }
        return tratarResposta(resposta);
    }

    // Em cada tentativa: timestamp e nonce NOVOS. A idempotency key e o body são os MESMOS.
    async function post(caminho, corpo, idempotencyKey) {
        if (!idempotencyKey) throw new Error('Idempotency-Key obrigatória em POST.');
        const timestamp = String(agora());
        const nonce = aleatorio(18).toString('base64url');
        const rawBody = JSON.stringify(corpo);
        const url = baseUrl + caminho;
        const pathname = new URL(url).pathname;
        const assinatura = assinar({ segredo: signingSecret, timestamp, nonce, metodo: 'POST', pathname, rawBody });

        let resposta;
        try {
            resposta = await fetchImpl(url, {
                method: 'POST',
                headers: {
                    Authorization: 'Bearer ' + apiKey,
                    'Content-Type': 'application/json',
                    'Idempotency-Key': idempotencyKey,
                    'X-Pagar-Timestamp': timestamp,
                    'X-Pagar-Nonce': nonce,
                    'X-Pagar-Signature': 'v1=' + assinatura
                },
                body: rawBody
            });
        } catch (e) {
            throw new ErroPagar('Sem resposta da Pagar', { incerto: true, codigo: 'REDE' });
        }
        return tratarResposta(resposta);
    }

    return { get, post };
}

// ATENÇÃO: o guia não mostra um exemplo completo das respostas. Esta função concentra
// TODA a suposição sobre os nomes dos campos (id, reference, amountMzn, status, receipt).
// Se um campo faltar, o serviço NÃO activa nada (falha fechada). Confirmar em TEST com respostas reais.
function normalizarPagamento(bruto) {
    const p = (bruto && (bruto.payment || bruto)) || {};
    const recibo = p.receipt || (bruto && bruto.receipt) || null;
    return {
        id: p.id,
        reference: p.reference,
        valorMzn: p.amountMzn,
        estado: p.status,
        retryAllowed: p.retryAllowed ?? (bruto && bruto.retryAllowed),
        mensagemSegura: p.safeMessage ?? (bruto && bruto.safeMessage),
        recibo: recibo ? { numero: recibo.number, url: recibo.url } : null
    };
}

module.exports = { criarClientePagar, assinar, normalizarPagamento, sha256Hex };
