'use strict';

// Persistência em memória com a MESMA interface do repo do Firestore, para testes.
// Transacções serializadas (como o isolamento do Firestore) e com rollback em caso de erro.

const clone = (x) => (x === undefined || x === null ? x : structuredClone(x));

class RepoMemoria {
    constructor() {
        this.pagamentos = new Map();
        this.subscricoes = new Map();
        this.eventos = new Map();
        this.estados = new Map();
        this.utilizadores = new Map();
        this.seq = 0;
        this._fila = Promise.resolve();
    }

    _snapshot() {
        return ['pagamentos', 'subscricoes', 'eventos', 'estados', 'utilizadores']
            .map((n) => [n, new Map([...this[n]].map(([k, v]) => [k, clone(v)]))]);
    }
    _restore(snap) { for (const [n, m] of snap) this[n] = m; }

    novoIdPagamento() { this.seq += 1; return 'P' + String(this.seq).padStart(4, '0'); }

    _tx() {
        const r = this;
        const juntar = (mapa, k, d) => mapa.set(k, { ...(mapa.get(k) || {}), ...clone(d) });
        return {
            async obterPagamento(id) { return clone(r.pagamentos.get(id)) || null; },
            guardarPagamento(id, d) { juntar(r.pagamentos, id, d); },
            async obterSubscricao(uid) { return clone(r.subscricoes.get(uid)) || null; },
            guardarSubscricao(uid, d) { juntar(r.subscricoes, uid, d); },
            async obterEvento(id) { return clone(r.eventos.get(id)) || null; },
            criarEvento(id, d) {
                if (r.eventos.has(id)) throw new Error('ALREADY_EXISTS');
                r.eventos.set(id, clone(d));
            },
            async obterEstadoAluno(uid) { return clone(r.estados.get(uid)) || null; },
            guardarEstadoAluno(uid, d) { r.estados.set(uid, clone(d)); },
            marcarUtilizadorPlano(uid, plano) { juntar(r.utilizadores, uid, { plano }); }
        };
    }

    transaccao(fn) {
        const executar = async () => {
            const snap = this._snapshot();
            try {
                // cede o controlo uma vez, para que os testes de concorrência sejam realistas
                await Promise.resolve();
                return await fn(this._tx());
            } catch (e) { this._restore(snap); throw e; }
        };
        const p = this._fila.then(executar, executar);
        this._fila = p.catch(() => {});
        return p;
    }

    async obterPagamento(id) { return clone(this.pagamentos.get(id)) || null; }
    async actualizarPagamento(id, parcial) {
        this.pagamentos.set(id, { ...(this.pagamentos.get(id) || {}), ...clone(parcial) });
    }
    async procurarPagamentoPorPagarId(pagarId) {
        for (const [id, pg] of this.pagamentos) {
            if (pg.pagarId === pagarId || (Array.isArray(pg.pagarIds) && pg.pagarIds.includes(pagarId))) {
                return { id, ...clone(pg) };
            }
        }
        return null;
    }
    async listarPorEstados(estados, limite) {
        return [...this.pagamentos].filter(([, p]) => estados.includes(p.estado)).slice(0, limite)
            .map(([id, p]) => ({ id, ...clone(p) }));
    }
    async listarAConfirmar(limite) {
        return [...this.pagamentos].filter(([, p]) => p.aConfirmar === true).slice(0, limite)
            .map(([id, p]) => ({ id, ...clone(p) }));
    }
    async listarSubscricoesActivasExpiradas(agoraMs, limite) {
        return [...this.subscricoes].filter(([, s]) => s.activa === true && s.expiraEm <= agoraMs).slice(0, limite)
            .map(([uid, s]) => ({ uid, ...clone(s) }));
    }
}

module.exports = { RepoMemoria };
