'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { criarClientePagar, assinar } = require('../src/pagar-cliente');
const { ErroPagar } = require('../src/erros');

const BASE = 'https://api.pagar.co.mz/api/v1';
const CHAVE = 'sk_test_exemplo';
const SEGREDO = 'sig_test_exemplo';

function falsoFetch(respostas) {
    const pedidos = [];
    const fn = async (url, opcoes) => {
        pedidos.push({ url, opcoes });
        const r = respostas.shift();
        if (r instanceof Error) throw r;
        return {
            ok: r.status >= 200 && r.status < 300,
            status: r.status,
            headers: { get: (n) => (r.headers || {})[n.toLowerCase()] },
            json: async () => r.corpo
        };
    };
    fn.pedidos = pedidos;
    return fn;
}

test('POST: cabeçalhos e assinatura HMAC conforme o guia', async () => {
    const f = falsoFetch([{ status: 202, corpo: { payment: { id: 'pay_1' } } }]);
    let relogio = 1_760_000_000_000;
    const cliente = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: f, agora: () => relogio });
    const corpo = { reference: 'ei-P1', amountMzn: 99 };
    await cliente.post('/payments', corpo, 'chave-1');

    const { url, opcoes } = f.pedidos[0];
    const h = opcoes.headers;
    assert.equal(url, BASE + '/payments');
    assert.equal(h.Authorization, 'Bearer ' + CHAVE);
    assert.equal(h['Content-Type'], 'application/json');
    assert.equal(h['Idempotency-Key'], 'chave-1');
    assert.match(h['X-Pagar-Timestamp'], /^\d{13}$/);
    assert.match(h['X-Pagar-Nonce'], /^[A-Za-z0-9_-]{16,128}$/);
    assert.match(h['X-Pagar-Signature'], /^v1=[0-9a-f]{64}$/);

    // Recalcula a assinatura de forma independente: pathname inclui /api/v1
    const bodyHash = crypto.createHash('sha256').update(opcoes.body).digest('hex');
    const canonical = [h['X-Pagar-Timestamp'], h['X-Pagar-Nonce'], 'POST', '/api/v1/payments', bodyHash].join('\n');
    const esperado = crypto.createHmac('sha256', SEGREDO).update(canonical).digest('hex');
    assert.equal(h['X-Pagar-Signature'], 'v1=' + esperado);
    assert.equal(opcoes.body, JSON.stringify(corpo));   // o body assinado é exactamente o enviado
});

test('segredos nunca aparecem no URL nem no corpo', async () => {
    const f = falsoFetch([{ status: 202, corpo: {} }]);
    const cliente = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: f });
    await cliente.post('/payments', { reference: 'ei-P1' }, 'k');
    const { url, opcoes } = f.pedidos[0];
    for (const segredo of [CHAVE, SEGREDO]) {
        assert.equal(url.includes(segredo), false);
        assert.equal(opcoes.body.includes(segredo), false);
    }
});

test('repetição: mesma idempotency key e mesmo body, timestamp e nonce novos', async () => {
    const f = falsoFetch([{ status: 503, corpo: { error: 'X' } }, { status: 202, corpo: {} }]);
    let t = 1_760_000_000_000;
    const cliente = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: f, agora: () => (t += 1000) });
    const corpo = { reference: 'ei-P1', amountMzn: 99 };
    await assert.rejects(() => cliente.post('/payments', corpo, 'k1'), (e) => e instanceof ErroPagar && e.incerto === true);
    await cliente.post('/payments', corpo, 'k1');
    const [a, b] = f.pedidos.map((p) => p.opcoes);
    assert.equal(a.headers['Idempotency-Key'], b.headers['Idempotency-Key']);
    assert.equal(a.body, b.body);
    assert.notEqual(a.headers['X-Pagar-Nonce'], b.headers['X-Pagar-Nonce']);
    assert.notEqual(a.headers['X-Pagar-Timestamp'], b.headers['X-Pagar-Timestamp']);
});

test('POST sem idempotency key é recusado', async () => {
    const cliente = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: falsoFetch([]) });
    await assert.rejects(() => cliente.post('/payments', {}, ''), /Idempotency-Key/);
});

test('classificação de erros: 4xx definitivo, 5xx/rede incerto, 429 com Retry-After', async () => {
    const f = falsoFetch([
        { status: 400, corpo: { error: 'VALIDATION', message: 'm', requestId: 'r1' } },
        { status: 500, corpo: {} },
        { status: 429, corpo: {}, headers: { 'retry-after': '7' } },
        new Error('ECONNRESET')
    ]);
    const c = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: f });
    await assert.rejects(() => c.post('/payments', {}, 'k'), (e) => e.status === 400 && e.incerto === false && e.requestId === 'r1' && e.codigo === 'VALIDATION');
    await assert.rejects(() => c.post('/payments', {}, 'k'), (e) => e.status === 500 && e.incerto === true);
    await assert.rejects(() => c.post('/payments', {}, 'k'), (e) => e.status === 429 && e.retryAfterMs === 7000);
    await assert.rejects(() => c.get('/wallet'), (e) => e.incerto === true && e.codigo === 'REDE');
});

test('GET usa apenas Authorization Bearer', async () => {
    const f = falsoFetch([{ status: 200, corpo: { id: 'pay_1' } }]);
    const c = criarClientePagar({ baseUrl: BASE, apiKey: CHAVE, signingSecret: SEGREDO, fetchImpl: f });
    await c.get('/payments/pay_1');
    assert.deepEqual(f.pedidos[0].opcoes, { headers: { Authorization: 'Bearer ' + CHAVE } });
});

test('assinar(): resultado determinístico para os mesmos dados', () => {
    const a = assinar({ segredo: 's', timestamp: '1760000000000', nonce: 'n'.repeat(16), metodo: 'post', pathname: '/api/v1/payments', rawBody: '{}' });
    const b = assinar({ segredo: 's', timestamp: '1760000000000', nonce: 'n'.repeat(16), metodo: 'POST', pathname: '/api/v1/payments', rawBody: '{}' });
    assert.equal(a, b);
    assert.notEqual(a, assinar({ segredo: 's', timestamp: '1760000000000', nonce: 'n'.repeat(16), metodo: 'POST', pathname: '/api/v1/payments', rawBody: '{ }' }));
});
