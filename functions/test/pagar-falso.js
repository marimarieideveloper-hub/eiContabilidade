'use strict';

// Simula a Pagar API: idempotência, consulta por id/reference, falhas de rede e respostas perdidas.

const { ErroPagar } = require('../src/erros');

class PagarFalso {
    constructor() {
        this.porId = new Map();
        this.porChave = new Map();     // idempotency key -> { corpoJson, id }
        this.chamadas = [];
        this.n = 0;
        this.proximosPostsFalham = [];  // 'rede' | 'resposta-perdida' | 'http-400' | 'http-500'
        this.moldarResposta = null;     // função para alterar o formato (testes de campos em falta)
    }

    _formatar(p) {
        const base = {
            id: p.id, reference: p.reference, amountMzn: p.amountMzn, status: p.status,
            retryAllowed: p.status === 'FAILED' || p.status === 'CANCELLED',
            safeMessage: 'mensagem segura',
            receipt: p.status === 'PAID' ? { number: 'R-' + p.id, url: 'https://recibo.example/' + p.id } : undefined
        };
        return this.moldarResposta ? this.moldarResposta(base) : base;
    }

    definirEstado(id, status) { this.porId.get(id).status = status; }
    porReference(ref) { return [...this.porId.values()].find((p) => p.reference === ref); }

    async post(caminho, corpo, chave) {
        this.chamadas.push({ metodo: 'POST', caminho, corpo, chave });
        const corpoJson = JSON.stringify(corpo);
        const modo = this.proximosPostsFalham.shift();

        if (modo === 'rede') throw new ErroPagar('rede', { incerto: true, codigo: 'REDE' });
        if (modo === 'http-400') throw new ErroPagar('inválido', { status: 400, codigo: 'VALIDATION' });
        if (modo === 'http-500') throw new ErroPagar('erro', { status: 500, incerto: true });

        const anterior = this.porChave.get(chave);
        if (anterior) {
            if (anterior.corpoJson !== corpoJson) {
                throw new ErroPagar('conflito', { status: 409, codigo: 'IDEMPOTENCY_CONFLICT' });
            }
            return { payment: this._formatar(this.porId.get(anterior.id)) };
        }

        this.n += 1;
        const p = { id: 'pay_' + this.n, reference: corpo.reference, amountMzn: corpo.amountMzn, status: 'PENDING' };
        this.porId.set(p.id, p);
        this.porChave.set(chave, { corpoJson, id: p.id });

        if (modo === 'resposta-perdida') throw new ErroPagar('timeout', { incerto: true, codigo: 'REDE' });
        return { payment: this._formatar(p) };
    }

    async get(caminho) {
        this.chamadas.push({ metodo: 'GET', caminho });
        let p;
        if (caminho.startsWith('/payments/by-reference/')) {
            p = this.porReference(decodeURIComponent(caminho.split('/').pop()));
        } else {
            p = this.porId.get(decodeURIComponent(caminho.split('/').pop()));
        }
        if (!p) throw new ErroPagar('não encontrado', { status: 404, codigo: 'NOT_FOUND' });
        return this._formatar(p);
    }
}

module.exports = { PagarFalso };
