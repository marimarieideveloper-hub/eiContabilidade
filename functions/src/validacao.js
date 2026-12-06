'use strict';

const { PLANOS, METODOS, VALOR_MIN_MZN, VALOR_MAX_MZN } = require('./config');
const { ErroNegocio } = require('./erros');

const REGEX_REFERENCIA = /^[A-Za-z0-9._:-]+$/;

function validarValor(valor) {
    if (!Number.isInteger(valor) || valor < VALOR_MIN_MZN || valor > VALOR_MAX_MZN) {
        throw new ErroNegocio('VALOR_INVALIDO',
            `O valor tem de ser um número inteiro entre ${VALOR_MIN_MZN} e ${VALOR_MAX_MZN} MZN.`);
    }
    return valor;
}

function validarReferencia(ref) {
    if (typeof ref !== 'string' || ref.length === 0 || !REGEX_REFERENCIA.test(ref)) {
        throw new ErroNegocio('REFERENCIA_INVALIDA', 'Referência inválida.');
    }
    return ref;
}

// Aceita "84XXXXXXX", "+258 84XXXXXXX" ou "258-84XXXXXXX" e devolve só os 9 dígitos.
function validarTelefone(metodo, telefone) {
    if (!METODOS[metodo]) {
        throw new ErroNegocio('METODO_INVALIDO', 'Método de pagamento inválido. Escolhe M-Pesa ou e-Mola.');
    }
    let t = String(telefone ?? '').replace(/[\s\-().]/g, '');
    if (t.startsWith('+258')) t = t.slice(4);
    else if (t.startsWith('00258')) t = t.slice(5);
    else if (t.length === 12 && t.startsWith('258')) t = t.slice(3);

    if (!/^\d{9}$/.test(t)) {
        throw new ErroNegocio('TELEFONE_INVALIDO', 'O número de telefone deve ter 9 dígitos.');
    }
    if (!METODOS[metodo].prefixos.includes(t.slice(0, 2))) {
        const nome = metodo === 'MPESA' ? 'M-Pesa' : 'e-Mola';
        throw new ErroNegocio('TELEFONE_METODO_INCOMPATIVEL',
            `Este número não é válido para ${nome} (deve começar por ${METODOS[metodo].prefixos.join(', ')}).`);
    }
    return t;
}

// O pedido do frontend só pode conter: planoId, metodo, telefone. Qualquer valor enviado é ignorado.
function validarPedido({ planoId, metodo, telefone } = {}) {
    const plano = Object.prototype.hasOwnProperty.call(PLANOS, planoId) ? PLANOS[planoId] : null;
    if (!plano) throw new ErroNegocio('PLANO_INVALIDO', 'Plano inválido.');
    const telefoneNormalizado = validarTelefone(metodo, telefone);
    validarValor(plano.valorMzn);
    return { plano, metodo, telefone: telefoneNormalizado };
}

function mascararTelefone(telefone) {
    const t = String(telefone ?? '');
    return t.length >= 4 ? `${t.slice(0, 2)}*****${t.slice(-2)}` : '***';
}

module.exports = { validarValor, validarReferencia, validarTelefone, validarPedido, mascararTelefone, REGEX_REFERENCIA };
