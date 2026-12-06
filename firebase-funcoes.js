// Funções do backend (Cloud Functions). Só é carregado nas páginas de pagamento.
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import { app } from "./firebase-config.js";
import { REGIAO_FUNCOES } from "./pagamentos-config.js";

const funcoes = getFunctions(app, REGIAO_FUNCOES);

export const chamar = (nome) => httpsCallable(funcoes, nome);
