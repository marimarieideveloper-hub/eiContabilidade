'use strict';

// Persistência em Firestore (Admin SDK). As regras de segurança NÃO se aplicam ao Admin SDK,
// por isso é daqui — e só daqui — que se escrevem pagamentos, subscrições e eventos.
//
// Datas: a lógica trabalha com milissegundos; no Firestore ficam como Timestamp,
// para as regras poderem comparar `expiraEm` com `request.time`.

const { Timestamp } = require('firebase-admin/firestore');

const CAMPOS_DATA = new Set([
    'criadoEm', 'actualizadoEm', 'confirmadoEm', 'expiraEm', 'expiraEmResultante', 'activadoEm', 'recebidoEm'
]);

function paraFirestore(objeto) {
    const saida = {};
    for (const [chave, valor] of Object.entries(objeto)) {
        if (valor === undefined) continue;                       // Firestore não aceita undefined
        saida[chave] = CAMPOS_DATA.has(chave) && typeof valor === 'number'
            ? Timestamp.fromMillis(valor)
            : valor;
    }
    return saida;
}

function deFirestore(dados) {
    if (!dados) return null;
    const saida = {};
    for (const [chave, valor] of Object.entries(dados)) {
        saida[chave] = valor instanceof Timestamp ? valor.toMillis() : valor;
    }
    return saida;
}

function criarRepoFirestore(db) {
    const pagamentos = () => db.collection('pagamentos');
    const subscricoes = () => db.collection('subscricoes');
    const eventos = () => db.collection('eventosWebhook');
    const estados = () => db.collection('estadoPagamentoAluno');
    const utilizadores = () => db.collection('utilizadores');

    const comId = (doc) => ({ id: doc.id, ...deFirestore(doc.data()) });

    // No Firestore, numa transacção todas as leituras têm de vir antes das escritas.
    function envolver(t) {
        return {
            async obterPagamento(id) { const d = await t.get(pagamentos().doc(id)); return deFirestore(d.data()); },
            guardarPagamento(id, dados) { t.set(pagamentos().doc(id), paraFirestore(dados), { merge: true }); },
            async obterSubscricao(uid) { const d = await t.get(subscricoes().doc(uid)); return deFirestore(d.data()); },
            guardarSubscricao(uid, dados) { t.set(subscricoes().doc(uid), paraFirestore(dados), { merge: true }); },
            async obterEvento(eventId) { const d = await t.get(eventos().doc(eventId)); return deFirestore(d.data()); },
            criarEvento(eventId, dados) { t.create(eventos().doc(eventId), paraFirestore(dados)); },
            async obterEstadoAluno(uid) { const d = await t.get(estados().doc(uid)); return deFirestore(d.data()); },
            guardarEstadoAluno(uid, dados) { t.set(estados().doc(uid), paraFirestore(dados)); },
            marcarUtilizadorPlano(uid, plano) { t.set(utilizadores().doc(uid), { plano }, { merge: true }); }
        };
    }

    return {
        novoIdPagamento: () => pagamentos().doc().id,

        transaccao: (fn) => db.runTransaction((t) => fn(envolver(t))),

        async obterPagamento(id) {
            const d = await pagamentos().doc(id).get();
            return deFirestore(d.data());
        },

        async actualizarPagamento(id, parcial) {
            await pagamentos().doc(id).set(paraFirestore(parcial), { merge: true });
        },

        async procurarPagamentoPorPagarId(pagarId) {
            const actual = await pagamentos().where('pagarId', '==', pagarId).limit(1).get();
            if (!actual.empty) return comId(actual.docs[0]);

            const historico = await pagamentos().where('pagarIds', 'array-contains', pagarId).limit(1).get();
            return historico.empty ? null : comId(historico.docs[0]);
        },

        async listarPorEstados(listaEstados, limite) {
            const q = await pagamentos().where('estado', 'in', listaEstados).limit(limite).get();
            return q.docs.map(comId);
        },

        async listarAConfirmar(limite) {
            const q = await pagamentos().where('aConfirmar', '==', true).limit(limite).get();
            return q.docs.map(comId);
        },

        async listarSubscricoesActivasExpiradas(agoraMs, limite) {
            const q = await subscricoes()
                .where('activa', '==', true)
                .where('expiraEm', '<=', Timestamp.fromMillis(agoraMs))
                .limit(limite).get();
            return q.docs.map((d) => ({ uid: d.id, ...deFirestore(d.data()) }));
        }
    };
}

module.exports = { criarRepoFirestore, paraFirestore, deFirestore };
