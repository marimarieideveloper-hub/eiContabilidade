'use strict';

const { randomUUID } = require('node:crypto');

// Lógica de negócio dos pagamentos e subscrições. Não depende do Firebase nem da rede:
// recebe um "repo" (persistência) e um "pagar" (cliente da API), o que permite testar tudo.
//
// Regras que este ficheiro garante:
//  - o preço e a duração vêm SEMPRE de config.PLANOS, nunca do frontend;
//  - nada é activado com base na resposta inicial (HTTP 202) nem só no conteúdo do webhook:
//    a activação só acontece depois de uma consulta autoritativa à Pagar (GET) que confirma
//    estado PAID, referência, ID e valor iguais ao registo local;
//  - cada evento do webhook produz efeitos no máximo uma vez (eventId único);
//  - a activação é idempotente e soma dias ao fim da validade actual.

const {
    PLANOS, DIA_MS, ESTADOS_ABERTOS, ESTADOS_FINAIS, LIMITES, PREFIXO_REFERENCIA
} = require('./config');
const { ErroNegocio, ErroPagar } = require('./erros');
const { validarPedido, mascararTelefone } = require('./validacao');
const { normalizarPagamento } = require('./pagar-cliente');
const { verificarAssinatura } = require('./webhook-assinatura');

const ESTADOS_PAGAR = new Set([
    'PENDING', 'PROCESSING', 'PAID', 'CANCELLED', 'FAILED', 'RECONCILIATION_REQUIRED', 'REFUNDED'
]);

const HORA_MS = 60 * 60 * 1000;

function criarServico({ repo, pagar, webhookSecret, agora = () => Date.now(), log = () => {} }) {

    const referenciaDe = (id) => PREFIXO_REFERENCIA + id;
    function idDeReferencia(referencia) {
        if (typeof referencia !== 'string' || !referencia.startsWith(PREFIXO_REFERENCIA)) return null;
        const resto = referencia.slice(PREFIXO_REFERENCIA.length);
        return /^[A-Za-z0-9]+$/.test(resto) ? resto : null;
    }

    async function actualizar(id, parcial) {
        await repo.actualizarPagamento(id, { ...parcial, actualizadoEm: agora() });
    }

    async function libertarBloqueio(uid, id) {
        await repo.transaccao(async (tx) => {
            const est = await tx.obterEstadoAluno(uid);
            if (est && est.abertoId === id) tx.guardarEstadoAluno(uid, { ...est, abertoId: null });
        });
    }

    function vistaPublica(pg, id) {
        return {
            pagamentoId: id,
            estado: pg.estado,
            plano: pg.planoId,
            valorMzn: pg.valorMzn,
            metodo: pg.metodo,
            mensagem: pg.mensagemSegura || null,
            podeTentarNovamente: ['FAILED', 'CANCELLED'].includes(pg.estado) && pg.retryAllowed === true
        };
    }

    // ---------- Criar pagamento ----------

    async function criarPagamento({ uid, planoId, metodo, telefone }) {
        if (!uid) throw new ErroNegocio('NAO_AUTENTICADO', 'Inicia sessão para continuar.', 401);

        // Só planoId, metodo e telefone são lidos. Qualquer "valor" enviado pelo frontend é ignorado.
        const { plano, telefone: tel } = validarPedido({ planoId, metodo, telefone });

        const id = repo.novoIdPagamento();
        const t0 = agora();

        await repo.transaccao(async (tx) => {
            const est = (await tx.obterEstadoAluno(uid)) || { abertoId: null, janelaInicioMs: 0, tentativas: 0 };

            let aberto = null;
            if (est.abertoId) aberto = await tx.obterPagamento(est.abertoId);
            if (aberto && ESTADOS_ABERTOS.includes(aberto.estado)) {
                throw new ErroNegocio('PAGAMENTO_EM_CURSO',
                    'Já tens um pagamento em curso. Termina-o ou aguarda o resultado.', 409,
                    { pagamentoId: est.abertoId });
            }

            const janelaNova = t0 - est.janelaInicioMs > HORA_MS;
            const janelaInicioMs = janelaNova ? t0 : est.janelaInicioMs;
            const tentativas = janelaNova ? 0 : est.tentativas;
            if (tentativas >= LIMITES.tentativasPorHora) {
                throw new ErroNegocio('DEMASIADAS_TENTATIVAS',
                    'Fizeste demasiadas tentativas. Tenta novamente daqui a pouco.', 429);
            }

            tx.guardarPagamento(id, {
                uid,
                planoId: plano.id,
                valorMzn: plano.valorMzn,
                dias: plano.dias,
                metodo,
                telefonePagador: tel,
                titulo: `Subscrição ${plano.nome} EI Contabilidade`,
                descricao: `Acesso aos conteúdos exclusivos durante ${plano.dias} dias`,
                reference: referenciaDe(id),
                idempotencyKey: `ei-pay-${id}`,
                estado: 'CRIADO',
                pagarId: null,
                pagarIds: [],
                tentativasPagar: [{ numero: 1, id: null, idempotencyKey: `ei-pay-${id}`, estado: 'CRIADO', criadoEm: t0 }],
                aConfirmar: false,
                envioIncerto: false,
                criadoEm: t0,
                actualizadoEm: t0
            });
            tx.guardarEstadoAluno(uid, { abertoId: id, janelaInicioMs, tentativas: tentativas + 1 });
        });

        const pg = await enviarParaPagar(id);
        return vistaPublica(pg, id);
    }

    // Envia (ou reenvia) o pedido à Pagar. O reenvio usa a MESMA idempotency key e o MESMO body,
    // reconstruído sempre a partir do registo local.
    async function enviarParaPagar(id) {
        const pg = await repo.obterPagamento(id);
        if (!pg) throw new ErroNegocio('PAGAMENTO_NAO_ENCONTRADO', 'Pagamento não encontrado.', 404);
        if (pg.pagarId) return pg;

        const corpo = {
            reference: pg.reference,
            title: pg.titulo,
            description: pg.descricao,
            amountMzn: pg.valorMzn,
            method: pg.metodo,
            payerPhone: pg.telefonePagador
        };

        let bruto;
        try {
            bruto = await pagar.post('/payments', corpo, pg.idempotencyKey);
        } catch (e) {
            if (!(e instanceof ErroPagar)) throw e;
            log('warn', 'Pedido à Pagar não concluído', {
                reference: pg.reference, status: e.status, codigo: e.codigo, requestId: e.requestId,
                telefone: mascararTelefone(pg.telefonePagador)
            });

            // Resultado incerto (rede, 5xx), limite (429) ou conflito (409): NÃO se cria nova operação.
            // O reconciliador volta a tentar com a mesma key, ou consulta por reference.
            if (e.incerto || e.status === 429 || e.status === 409) {
                await actualizar(id, { estado: pg.estado === 'CRIADO' ? 'PENDING' : pg.estado, envioIncerto: true });
                return repo.obterPagamento(id);
            }

            // Recusa definitiva (400/401/403...): fecha o pedido e liberta o aluno.
            await actualizar(id, {
                estado: 'REJEITADO',
                mensagemSegura: 'Não foi possível iniciar o pagamento. Tenta novamente mais tarde.',
                codigoErro: e.codigo,
                requestId: e.requestId || null
            });
            await libertarBloqueio(pg.uid, id);
            throw new ErroNegocio('PAGAMENTO_RECUSADO',
                'Não foi possível iniciar o pagamento. Tenta novamente mais tarde.', 502);
        }

        const n = normalizarPagamento(bruto);

        if (!n.id) {
            // Aceite mas sem ID legível: não assumimos nada; o reconciliador consulta por reference.
            await actualizar(id, { estado: 'PENDING', envioIncerto: true });
            return repo.obterPagamento(id);
        }

        const estadoRemoto = ESTADOS_PAGAR.has(n.estado) ? n.estado : 'PENDING';

        await repo.transaccao(async (tx) => {
            const actual = await tx.obterPagamento(id);
            if (!actual) return;
            const tentativas = actual.tentativasPagar || [];
            const indice = tentativas.findIndex(t => t.idempotencyKey === actual.idempotencyKey);
            if (indice >= 0) {
                tentativas[indice] = { ...tentativas[indice], id: n.id, estado: estadoRemoto, actualizadoEm: agora() };
            }
            tx.guardarPagamento(id, {
                pagarId: n.id,
                pagarIds: [...new Set([...(actual.pagarIds || []), n.id])],
                tentativasPagar: tentativas,
                estado: estadoRemoto === 'PAID' ? 'PENDING' : estadoRemoto,
                envioIncerto: false,
                aConfirmar: estadoRemoto === 'PAID'
            });
        });

        if (estadoRemoto === 'PAID') {
            try { await sincronizarPagamento(id); } catch (e) { log('warn', 'Confirmação adiada', { reference: pg.reference }); }
        } else {
            await registarEstadoRemoto(id, { ...n, estadoLocal: estadoRemoto });
        }
        return repo.obterPagamento(id);
    }

    // ---------- Estados que NÃO são "pago" ----------

    async function registarEstadoRemoto(id, n) {
        await repo.transaccao(async (tx) => {
            const pg = await tx.obterPagamento(id);
            if (!pg) return;

            // Um pagamento PAID nunca regride, excepto para REFUNDED (que fica para revisão manual).
            if (pg.estado === 'PAID' && n.estadoLocal !== 'REFUNDED') return;

            const final = ESTADOS_FINAIS.includes(n.estadoLocal);
            const est = final ? await tx.obterEstadoAluno(pg.uid) : null;

            tx.guardarPagamento(id, {
                estado: n.estadoLocal,
                pagarId: pg.pagarId || n.id || null,
                retryAllowed: n.retryAllowed ?? null,
                mensagemSegura: n.mensagemSegura ?? null,
                aConfirmar: false,
                envioIncerto: false,
                revisaoManual: n.estadoLocal === 'REFUNDED' ? true : (pg.revisaoManual || false),
                actualizadoEm: agora()
            });
            if (est && est.abertoId === id) tx.guardarEstadoAluno(pg.uid, { ...est, abertoId: null });
        });
    }

    // ---------- Consulta autoritativa + activação ----------

    function encontrarDivergencia(pg, n, pagarIdEsperado = pg.pagarId) {
        if (n.reference !== undefined && n.reference !== pg.reference) return 'REFERENCIA';
        if (pagarIdEsperado && n.id !== undefined && n.id !== pagarIdEsperado) return 'ID';
        if (n.estado === 'PAID') {
            // Falha fechada: para activar, todos estes campos têm de existir e coincidir.
            if (n.id === undefined || n.reference === undefined) return 'CAMPOS_EM_FALTA';
            if (n.valorMzn !== pg.valorMzn) return 'VALOR';
        }
        return null;
    }

    async function sincronizarPagamento(id, pagarIdEvento = null) {
        const pg = await repo.obterPagamento(id);
        if (!pg) return null;

        if (pg.estado === 'PAID' || pg.estado === 'REFUNDED') {
            if (pg.aConfirmar) await actualizar(id, { aConfirmar: false });
            return pg;
        }

        const idsConhecidos = [pg.pagarId, ...(pg.pagarIds || []), ...(pg.tentativasPagar || []).map(t => t.id)].filter(Boolean);
        if (pagarIdEvento && !idsConhecidos.includes(pagarIdEvento)) return pg;
        const idConsulta = pagarIdEvento || pg.pagarId;
        const caminho = idConsulta
            ? `/payments/${encodeURIComponent(idConsulta)}`
            : `/payments/by-reference/${encodeURIComponent(pg.reference)}`;
        const n = normalizarPagamento(await pagar.get(caminho));

        const divergencia = encontrarDivergencia(pg, n, idConsulta || pg.pagarId);
        if (divergencia || !ESTADOS_PAGAR.has(n.estado)) {
            const motivo = divergencia || 'ESTADO_DESCONHECIDO';
            log('error', 'Divergência ao confirmar pagamento', { reference: pg.reference, motivo });
            await actualizar(id, { estado: 'DIVERGENTE', divergencia: motivo, aConfirmar: false });
            return repo.obterPagamento(id);
        }

        if (n.estado === 'PAID') return activarSubscricao(id, n);

        if (pagarIdEvento && pagarIdEvento !== pg.pagarId) {
            await repo.transaccao(async (tx) => {
                const actual = await tx.obterPagamento(id);
                if (!actual) return;
                const tentativas = (actual.tentativasPagar || []).map(t => t.id === pagarIdEvento ? { ...t, estado: n.estado, actualizadoEm: agora() } : t);
                tx.guardarPagamento(id, { tentativasPagar: tentativas });
            });
            return repo.obterPagamento(id);
        }

        await registarEstadoRemoto(id, { ...n, estadoLocal: n.estado });
        return repo.obterPagamento(id);
    }

    async function activarSubscricao(id, n) {
        let resultado = null;
        await repo.transaccao(async (tx) => {
            const pg = await tx.obterPagamento(id);
            if (!pg) return;
            if (pg.estado === 'PAID') { resultado = pg; return; }   // idempotente: já activado

            const plano = PLANOS[pg.planoId];                       // duração do backend, não do pedido
            if (!plano) throw new ErroNegocio('PLANO_INVALIDO', 'Plano desconhecido.', 500);

            const sub = await tx.obterSubscricao(pg.uid);
            const est = await tx.obterEstadoAluno(pg.uid);
            const t = agora();
            const base = Math.max(t, (sub && sub.expiraEm) || 0);  // renovar soma ao fim da validade actual
            const expiraEm = base + plano.dias * DIA_MS;

            tx.guardarPagamento(id, {
                estado: 'PAID',
                pagarId: pg.pagarId || n.id,
                confirmadoEm: t,
                expiraEmResultante: expiraEm,
                recibo: n.recibo || null,
                aConfirmar: false,
                envioIncerto: false,
                divergencia: null,
                actualizadoEm: t
            });
            tx.guardarSubscricao(pg.uid, {
                planoId: pg.planoId,
                activa: true,
                activadoEm: t,
                expiraEm,
                ultimoPagamentoId: id
            });
            tx.marcarUtilizadorPlano(pg.uid, 'pago');
            if (est && est.abertoId === id) tx.guardarEstadoAluno(pg.uid, { ...est, abertoId: null });
        });
        return resultado || repo.obterPagamento(id);
    }

    // ---------- Webhook ----------

    async function processarWebhook({ rawBody, cabecalhos }) {
        const h = {};
        for (const [k, v] of Object.entries(cabecalhos || {})) h[k.toLowerCase()] = v;

        // 1) Assinatura e prazo, sobre o corpo BRUTO, antes de qualquer parse
        const verificacao = verificarAssinatura({
            rawBody, cabecalho: h['pagar-signature'], segredo: webhookSecret, agoraMs: agora()
        });
        if (!verificacao.ok) {
            log('warn', 'Webhook rejeitado', { motivo: verificacao.motivo });
            throw new ErroNegocio('ASSINATURA_INVALIDA', 'Assinatura inválida.', 401);
        }

        // 2) Só agora se lê o conteúdo
        const eventId = h['pagar-event-id'];
        const tipo = h['pagar-event-type'];
        if (!eventId || !tipo) throw new ErroNegocio('CABECALHOS_EM_FALTA', 'Cabeçalhos do evento em falta.', 400);

        let evento;
        try {
            evento = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
        } catch (e) {
            throw new ErroNegocio('CORPO_INVALIDO', 'Corpo inválido.', 400);
        }

        // Evento de teste manual: não tem efeitos
        if (tipo === 'webhook.test') return { resultado: 'teste' };

        // Só tratamos pagamentos (C2B). Top-ups e payouts não são usados neste projecto.
        const dados = (evento && (evento.data || evento)) || {};
        const interno = dados.payment || dados;
        const referencia = interno.reference;
        let pagamentoId = idDeReferencia(referencia);
        if (!pagamentoId && interno.id) {
            const encontrado = await repo.procurarPagamentoPorPagarId(interno.id);
            pagamentoId = encontrado ? encontrado.id : null;
        }
        const relevante = tipo === 'payment.succeeded' || tipo === 'payment.failed';

        // 3) Evento + marca "a confirmar" na MESMA transacção; eventId único impede efeitos repetidos
        let duplicado = false;
        let associado = false;
        await repo.transaccao(async (tx) => {
            if (await tx.obterEvento(eventId)) { duplicado = true; return; }
            const pg = pagamentoId ? await tx.obterPagamento(pagamentoId) : null;
            associado = Boolean(pg);
            tx.criarEvento(eventId, {
                tipo,
                recebidoEm: agora(),
                pagamentoId: associado ? pagamentoId : null,
                resultado: !relevante ? 'ignorado' : associado ? 'aceite' : 'sem_pedido'
            });
            if (pg && relevante) {
                tx.guardarPagamento(pagamentoId, { aConfirmar: true, ultimoEventoId: eventId, actualizadoEm: agora() });
            }
        });

        if (duplicado) return { resultado: 'duplicado' };

        // 4) Confirmação autoritativa. Se falhar, responde-se 2xx na mesma: o reconciliador retoma.
        if (associado && relevante) {
            try { await sincronizarPagamento(pagamentoId, interno.id || null); }
            catch (e) { log('warn', 'Confirmação adiada', { eventId, tipo, motivo: e && e.codigo }); }
        }
        return { resultado: 'ok' };
    }

    // ---------- Reconciliação e expiração ----------

    async function reconciliar({ limite = 50 } = {}) {
        const vistos = new Map();
        for (const pg of await repo.listarPorEstados(['CRIADO', 'PENDING', 'PROCESSING'], limite)) vistos.set(pg.id, pg);
        for (const pg of await repo.listarAConfirmar(limite)) vistos.set(pg.id, pg);

        let processados = 0;
        for (const pg of vistos.values()) {
            if (!pg.aConfirmar && agora() - pg.criadoEm < LIMITES.reconciliarAposMs) continue;
            try {
                if (!pg.pagarId) {
                    // Nunca criar outra operação: primeiro consulta por reference; só se não existir, reenvia (mesma key).
                    try { await sincronizarPagamento(pg.id); }
                    catch (e) {
                        if (e instanceof ErroPagar && e.status === 404) await enviarParaPagar(pg.id);
                        else throw e;
                    }
                } else {
                    await sincronizarPagamento(pg.id);
                }
                processados += 1;
            } catch (e) {
                log('warn', 'Reconciliação falhou', { pagamentoId: pg.id, codigo: e && e.codigo });
            }
        }
        return { processados };
    }

    async function expirarSubscricoes({ limite = 200 } = {}) {
        const lista = await repo.listarSubscricoesActivasExpiradas(agora(), limite);
        let expiradas = 0;

        for (const { uid } of lista) {
            const expirou = await repo.transaccao(async (tx) => {
                const sub = await tx.obterSubscricao(uid);

                if (!sub || !sub.activa || sub.expiraEm > agora()) {
                    return false;
                }

                tx.guardarSubscricao(uid, { activa: false });
                tx.marcarUtilizadorPlano(uid, 'gratuito');

                return true;
            });

            if (expirou) expiradas += 1;
        }

        return { expiradas };
    }

    // ---------- Repetição de pagamentos ----------

    async function repetirPagamento({ uid, pagamentoId }) {
        const t0 = agora();

        await repo.transaccao(async (tx) => {
            const pg = await tx.obterPagamento(pagamentoId);
            if (!pg || pg.uid !== uid) {
                throw new ErroNegocio('PAGAMENTO_NAO_ENCONTRADO', 'Pagamento não encontrado.', 404);
            }

            if (!['FAILED', 'CANCELLED'].includes(pg.estado) || pg.retryAllowed !== true) {
                throw new ErroNegocio('PAGAMENTO_NAO_REPETIVEL', 'Este pagamento não pode ser repetido.', 409);
            }

            const est = await tx.obterEstadoAluno(uid) || {
                abertoId: null,
                janelaInicioMs: 0,
                tentativas: 0
            };

            if (est.abertoId && est.abertoId !== pagamentoId) {
                const aberto = await tx.obterPagamento(est.abertoId);
                if (aberto && ESTADOS_ABERTOS.includes(aberto.estado)) {
                    throw new ErroNegocio('PAGAMENTO_EM_CURSO', 'Já existe um pagamento em curso.', 409);
                }
            }

            let janelaInicioMs = est.janelaInicioMs || 0;
            let tentativas = est.tentativas || 0;

            if (!janelaInicioMs || t0 - janelaInicioMs > HORA_MS) {
                janelaInicioMs = t0;
                tentativas = 0;
            }

            if (tentativas >= LIMITES.tentativasPorHora) {
                throw new ErroNegocio('DEMASIADAS_TENTATIVAS', 'Limite de tentativas atingido. Tente novamente mais tarde.', 429);
            }

            const idempotencyKey = `ei-pay-${pagamentoId}-${randomUUID()}`;
            const historico = pg.tentativasPagar || [];

            tx.guardarPagamento(pagamentoId, {
                estado: 'CRIADO',
                pagarId: null,
                idempotencyKey,
                tentativasPagar: [
                    ...historico,
                    {
                        numero: historico.length + 1,
                        id: null,
                        idempotencyKey,
                        estado: 'CRIADO',
                        criadoEm: t0
                    }
                ],
                retryAllowed: false,
                aConfirmar: false,
                envioIncerto: false,
                ultimaConsultaMs: null,
                actualizadoEm: t0
            });

            tx.guardarEstadoAluno(uid, {
                abertoId: pagamentoId,
                janelaInicioMs,
                tentativas: tentativas + 1
            });
        });

        await enviarParaPagar(pagamentoId);
        return vistaPublica(await repo.obterPagamento(pagamentoId), pagamentoId);
    }
    // ---------- Consultas do aluno ----------

    // "Verificar agora": só o dono, no máximo de 15 em 15 segundos por pagamento.
    async function verificarPagamento({ uid, pagamentoId }) {
        const pg = await repo.obterPagamento(pagamentoId);
        if (!pg || pg.uid !== uid) throw new ErroNegocio('PAGAMENTO_NAO_ENCONTRADO', 'Pagamento não encontrado.', 404);

        if (pg.estado !== 'PAID' && pg.estado !== 'REFUNDED') {
            const t = agora();
            if (pg.ultimaConsultaMs && t - pg.ultimaConsultaMs < LIMITES.consultaManualMs) {
                return vistaPublica(pg, pagamentoId);
            }
            await actualizar(pagamentoId, { ultimaConsultaMs: t });
            try {
                if (pg.pagarId) await sincronizarPagamento(pagamentoId);
            } catch (e) { log('warn', 'Consulta manual falhou', { pagamentoId, codigo: e && e.codigo }); }
        }
        return vistaPublica(await repo.obterPagamento(pagamentoId), pagamentoId);
    }

    function listarPlanos() {
        return Object.values(PLANOS).map((p) => ({ id: p.id, nome: p.nome, valorMzn: p.valorMzn, dias: p.dias }));
    }

    return {
        criarPagamento, repetirPagamento, enviarParaPagar, sincronizarPagamento, processarWebhook,
        reconciliar, expirarSubscricoes, verificarPagamento, listarPlanos
    };
}

module.exports = { criarServico };
