'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { criarRepoFirestore } = require('../src/repo-firestore');
const { criarServico } = require('../src/servico');
const { PagarFalso } = require('./pagar-falso');
const { DIA_MS } = require('../src/config');

test('Firestore: duas renovações simultâneas de pagamentos distintos acumulam os dias', {
    skip: !process.env.FIRESTORE_EMULATOR_HOST
}, async () => {
    const app = initializeApp(
        { projectId: 'demo-eicontabilidade-concorrencia' },
        'teste-concorrencia-' + process.pid + '-' + Date.now()
    );
    const db = getFirestore(app);

    const sufixo = process.pid + '-' + Date.now();
    const uid = 'aluno-concorrencia-' + sufixo;
    const idA = 'pag-concorrencia-a-' + sufixo;
    const idB = 'pag-concorrencia-b-' + sufixo;
    const agora = Date.now();
    const expiraInicial = agora + 10 * DIA_MS;

    const refs = [
        db.collection('pagamentos').doc(idA),
        db.collection('pagamentos').doc(idB),
        db.collection('subscricoes').doc(uid),
        db.collection('utilizadores').doc(uid)
    ];

    try {
        await refs[2].set({
            planoId: 'mensal',
            activa: true,
            activadoEm: Timestamp.fromMillis(agora - 20 * DIA_MS),
            expiraEm: Timestamp.fromMillis(expiraInicial),
            ultimoPagamentoId: 'pagamento-anterior'
        });

        await refs[3].set({ plano: 'pago' });

        await refs[0].set({
            uid,
            planoId: 'mensal',
            valorMzn: 99,
            reference: 'ei-' + idA,
            pagarId: 'pay_int_a',
            estado: 'PENDING',
            aConfirmar: true,
            envioIncerto: false,
            criadoEm: agora,
            actualizadoEm: agora
        });

        await refs[1].set({
            uid,
            planoId: 'semestral',
            valorMzn: 499,
            reference: 'ei-' + idB,
            pagarId: 'pay_int_b',
            estado: 'PENDING',
            aConfirmar: true,
            envioIncerto: false,
            criadoEm: agora,
            actualizadoEm: agora
        });

        const pagar = new PagarFalso();

        pagar.porId.set('pay_int_a', {
            id: 'pay_int_a',
            reference: 'ei-' + idA,
            amountMzn: 99,
            status: 'PAID'
        });

        pagar.porId.set('pay_int_b', {
            id: 'pay_int_b',
            reference: 'ei-' + idB,
            amountMzn: 499,
            status: 'PAID'
        });

        // Garante que as duas consultas remotas terminam antes das duas activaçōes.
        const getOriginal = pagar.get.bind(pagar);
        let consultas = 0;
        let libertar;
        const ambasConsultas = new Promise((resolve) => { libertar = resolve; });

        pagar.get = async (caminho) => {
            const resposta = await getOriginal(caminho);
            consultas += 1;
            if (consultas === 2) libertar();
            await ambasConsultas;
            return resposta;
        };

        const repo = criarRepoFirestore(db);
        const servico = criarServico({
            repo,
            pagar,
            webhookSecret: 'segredo-exclusivo-de-teste',
            agora: () => agora
        });

        const resultados = await Promise.all([
            servico.sincronizarPagamento(idA),
            servico.sincronizarPagamento(idB)
        ]);

        assert.equal(resultados.length, 2);
        assert.ok(resultados.every((p) => p && p.estado === 'PAID'));

        const subSnap = await refs[2].get();
        const sub = subSnap.data();

        assert.equal(sub.activa, true);
        assert.equal(sub.expiraEm.toMillis(), expiraInicial + 210 * DIA_MS);
        assert.ok([idA, idB].includes(sub.ultimoPagamentoId));

        const [pgA, pgB] = await Promise.all([refs[0].get(), refs[1].get()]);
        assert.equal(pgA.data().estado, 'PAID');
        assert.equal(pgB.data().estado, 'PAID');

        const utilizador = await refs[3].get();
        assert.equal(utilizador.data().plano, 'pago');
    } finally {
        await Promise.all(refs.map((ref) => ref.delete()));
        await deleteApp(app);
    }
});
