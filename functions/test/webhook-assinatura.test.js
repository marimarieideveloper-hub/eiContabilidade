'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { verificarAssinatura, calcularAssinatura } = require('../src/webhook-assinatura');

const SEGREDO = 'whsec_test_exemplo';
const AGORA = 1_760_000_000_000;
const T = Math.floor(AGORA / 1000);
const corpo = '{"data":{"reference":"ei-P1"}}';
const cab = (t, sig) => `t=${t},v1=${sig}`;

test('assinatura válida', () => {
    const r = verificarAssinatura({ rawBody: corpo, cabecalho: cab(T, calcularAssinatura(SEGREDO, T, corpo)), segredo: SEGREDO, agoraMs: AGORA });
    assert.equal(r.ok, true);
});

test('aceita Buffer como corpo bruto', () => {
    const r = verificarAssinatura({ rawBody: Buffer.from(corpo), cabecalho: cab(T, calcularAssinatura(SEGREDO, T, corpo)), segredo: SEGREDO, agoraMs: AGORA });
    assert.equal(r.ok, true);
});

test('assinatura falsa, segredo errado e corpo alterado são rejeitados', () => {
    const boa = calcularAssinatura(SEGREDO, T, corpo);
    assert.equal(verificarAssinatura({ rawBody: corpo, cabecalho: cab(T, 'a'.repeat(64)), segredo: SEGREDO, agoraMs: AGORA }).motivo, 'ASSINATURA_INVALIDA');
    assert.equal(verificarAssinatura({ rawBody: corpo, cabecalho: cab(T, boa), segredo: 'outro', agoraMs: AGORA }).ok, false);
    assert.equal(verificarAssinatura({ rawBody: corpo + ' ', cabecalho: cab(T, boa), segredo: SEGREDO, agoraMs: AGORA }).ok, false);
});

test('timestamp fora de 300 segundos é rejeitado (passado e futuro)', () => {
    const f = (t) => verificarAssinatura({ rawBody: corpo, cabecalho: cab(t, calcularAssinatura(SEGREDO, t, corpo)), segredo: SEGREDO, agoraMs: AGORA });
    assert.equal(f(T - 301).motivo, 'TIMESTAMP_EXPIRADO');
    assert.equal(f(T + 301).motivo, 'TIMESTAMP_EXPIRADO');
    assert.equal(f(T - 299).ok, true);
});

test('cabeçalhos malformados ou em falta são rejeitados', () => {
    for (const mau of [undefined, '', 'v1=abc', `t=${T}`, `t=abc,v1=${'a'.repeat(64)}`, 'lixo']) {
        assert.equal(verificarAssinatura({ rawBody: corpo, cabecalho: mau, segredo: SEGREDO, agoraMs: AGORA }).ok, false, String(mau));
    }
});

test('comprimento diferente não rebenta a comparação em tempo constante', () => {
    assert.equal(verificarAssinatura({ rawBody: corpo, cabecalho: cab(T, 'abc'), segredo: SEGREDO, agoraMs: AGORA }).ok, false);
});

test('sem segredo configurado, tudo é rejeitado', () => {
    assert.equal(verificarAssinatura({ rawBody: corpo, cabecalho: cab(T, calcularAssinatura('', T, corpo)), segredo: '', agoraMs: AGORA }).motivo, 'SEM_SEGREDO');
});

test('vários v1 (rotação de segredo): basta um válido', () => {
    const boa = calcularAssinatura(SEGREDO, T, corpo);
    const r = verificarAssinatura({ rawBody: corpo, cabecalho: `t=${T},v1=${'b'.repeat(64)},v1=${boa}`, segredo: SEGREDO, agoraMs: AGORA });
    assert.equal(r.ok, true);
});
