'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarValor, validarTelefone, validarPedido, validarReferencia } = require('../src/validacao');
const { PLANOS } = require('../src/config');

test('valores: 20 e 40000 aceites; 19, 40001, decimais e não-números rejeitados', () => {
    assert.equal(validarValor(20), 20);
    assert.equal(validarValor(40000), 40000);
    for (const mau of [19, 40001, 99.5, 0, -5, NaN, '99', null, undefined, Infinity]) {
        assert.throws(() => validarValor(mau), { codigo: 'VALOR_INVALIDO' }, String(mau));
    }
});

test('os três planos têm preço dentro dos limites da Pagar', () => {
    assert.deepEqual(Object.values(PLANOS).map((p) => [p.valorMzn, p.dias]), [[99, 30], [499, 180], [899, 365]]);
    for (const p of Object.values(PLANOS)) assert.doesNotThrow(() => validarValor(p.valorMzn));
});

test('telefone: formatos e prefixos por método', () => {
    assert.equal(validarTelefone('MPESA', '840000001'), '840000001');
    assert.equal(validarTelefone('MPESA', '85 000 0001'), '850000001');
    assert.equal(validarTelefone('EMOLA', '860000001'), '860000001');
    assert.equal(validarTelefone('EMOLA', '880000001'), '880000001');
    assert.equal(validarTelefone('MPESA', '+258 84 000 0001'), '840000001');
    assert.equal(validarTelefone('MPESA', '258840000001'), '840000001');
});

test('telefone do método errado, curto ou com letras é rejeitado', () => {
    assert.throws(() => validarTelefone('MPESA', '860000001'), { codigo: 'TELEFONE_METODO_INCOMPATIVEL' });
    assert.throws(() => validarTelefone('EMOLA', '840000001'), { codigo: 'TELEFONE_METODO_INCOMPATIVEL' });
    assert.throws(() => validarTelefone('MPESA', '84000'), { codigo: 'TELEFONE_INVALIDO' });
    assert.throws(() => validarTelefone('MPESA', '84abc0001'), { codigo: 'TELEFONE_INVALIDO' });
    assert.throws(() => validarTelefone('PAYPAL', '840000001'), { codigo: 'METODO_INVALIDO' });
});

test('pedido: plano desconhecido (incluindo chaves especiais) é rejeitado', () => {
    for (const mau of ['gratis', '', undefined, '__proto__', 'constructor', 'toString']) {
        assert.throws(() => validarPedido({ planoId: mau, metodo: 'MPESA', telefone: '840000001' }),
            { codigo: 'PLANO_INVALIDO' }, String(mau));
    }
    const ok = validarPedido({ planoId: 'anual', metodo: 'EMOLA', telefone: '860000001' });
    assert.equal(ok.plano.valorMzn, 899);
});

test('referência: só letras, números, ponto, underscore, dois-pontos e hífen', () => {
    assert.equal(validarReferencia('ei-P0001'), 'ei-P0001');
    for (const mau of ['', 'a b', 'ei/1', 'ei?x', null]) {
        assert.throws(() => validarReferencia(mau), { codigo: 'REFERENCIA_INVALIDA' });
    }
});
