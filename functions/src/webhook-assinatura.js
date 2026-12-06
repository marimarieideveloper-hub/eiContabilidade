'use strict';

// Validação do webhook da Pagar (guia, secção 9):
//   Pagar-Signature: t=<segundos>,v1=<hex>
//   HMAC-SHA256(webhook_secret, timestamp + "." + rawBody), comparação em tempo constante.

const crypto = require('node:crypto');

const TOLERANCIA_S = 300;

function lerCabecalho(cabecalho) {
    const partes = String(cabecalho || '').split(',').map((p) => p.trim());
    let t = null;
    const v1 = [];
    for (const parte of partes) {
        const i = parte.indexOf('=');
        if (i < 0) continue;
        const chave = parte.slice(0, i);
        const valor = parte.slice(i + 1);
        if (chave === 't') t = valor;
        else if (chave === 'v1') v1.push(valor);
    }
    return { t, v1 };
}

function iguaisEmTempoConstante(hexA, hexB) {
    if (!/^[0-9a-f]+$/i.test(hexA) || hexA.length !== hexB.length) return false;
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
}

function calcularAssinatura(segredo, timestamp, rawBody) {
    return crypto.createHmac('sha256', segredo).update(`${timestamp}.${rawBody}`).digest('hex');
}

function verificarAssinatura({ rawBody, cabecalho, segredo, agoraMs = Date.now() }) {
    if (!segredo) return { ok: false, motivo: 'SEM_SEGREDO' };
    const corpo = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
    const { t, v1 } = lerCabecalho(cabecalho);

    if (!t || !/^\d+$/.test(t) || v1.length === 0) return { ok: false, motivo: 'CABECALHO_INVALIDO' };
    if (Math.abs(agoraMs / 1000 - Number(t)) > TOLERANCIA_S) return { ok: false, motivo: 'TIMESTAMP_EXPIRADO' };

    const esperado = calcularAssinatura(segredo, t, corpo);
    const valida = v1.some((candidata) => iguaisEmTempoConstante(candidata, esperado));
    return valida ? { ok: true } : { ok: false, motivo: 'ASSINATURA_INVALIDA' };
}

module.exports = { verificarAssinatura, calcularAssinatura, lerCabecalho, TOLERANCIA_S };
