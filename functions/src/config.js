'use strict';

// Fonte única da verdade para planos e preços. O frontend NUNCA envia valores:
// só envia o identificador do plano, e o backend procura aqui o preço e a duração.
const PLANOS = Object.freeze({
    mensal: Object.freeze({ id: 'mensal', nome: 'Mensal', valorMzn: 99, dias: 30 }),
    semestral: Object.freeze({ id: 'semestral', nome: 'Semestral', valorMzn: 499, dias: 180 })
    // Plano anual (899 MT / 365 dias) desactivado por agora: para o reactivar, basta voltar a acrescentá-lo aqui.
});

// Prefixos aceites por método (guia da Pagar, secção 8)
const METODOS = Object.freeze({
    MPESA: Object.freeze({ prefixos: ['84', '85'] }),
    EMOLA: Object.freeze({ prefixos: ['86', '87', '88'] })
});

const VALOR_MIN_MZN = 20;
const VALOR_MAX_MZN = 40000;

const DIA_MS = 24 * 60 * 60 * 1000;

// Estados "em aberto": o aluno ainda não pode iniciar outro pagamento
const ESTADOS_ABERTOS = Object.freeze(['CRIADO', 'PENDING', 'PROCESSING']);

// Estados em que o pedido já não vai mudar por si só (liberta o bloqueio do aluno)
const ESTADOS_FINAIS = Object.freeze(['PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'REJEITADO']);

const LIMITES = Object.freeze({
    tentativasPorHora: 5,
    // Mínimo entre consultas manuais "verificar agora" do mesmo pagamento
    consultaManualMs: 15 * 1000,
    // O reconciliador não mexe em pedidos criados há menos do que isto
    reconciliarAposMs: 20 * 1000
});

const PREFIXO_REFERENCIA = 'ei-';

module.exports = {
    PLANOS, METODOS, VALOR_MIN_MZN, VALOR_MAX_MZN, DIA_MS,
    ESTADOS_ABERTOS, ESTADOS_FINAIS, LIMITES, PREFIXO_REFERENCIA
};
