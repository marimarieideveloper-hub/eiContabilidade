'use strict';

// Erro "esperado" do negócio: tem um código estável e uma mensagem segura para mostrar ao aluno.
class ErroNegocio extends Error {
    constructor(codigo, mensagem, http = 400, detalhes = undefined) {
        super(mensagem);
        this.name = 'ErroNegocio';
        this.codigo = codigo;
        this.http = http;
        this.detalhes = detalhes;
    }
}

// Erro devolvido pela Pagar API. `incerto` = não sabemos se a operação foi aceite
// (timeout, rede, 5xx): nesse caso repete-se com a MESMA idempotency key e o MESMO body.
class ErroPagar extends Error {
    constructor(mensagem, { status = 0, codigo = 'PAGAR_ERRO', requestId, incerto = false, retryAfterMs } = {}) {
        super(mensagem);
        this.name = 'ErroPagar';
        this.status = status;
        this.codigo = codigo;
        this.requestId = requestId;
        this.incerto = incerto;
        this.retryAfterMs = retryAfterMs;
    }
}

module.exports = { ErroNegocio, ErroPagar };
