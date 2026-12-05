// Funções partilhadas pelas páginas de login, cadastro e recuperação

import { db } from "../firebase-config.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export function traduzirErro(erro) {
    const mensagens = {
        "auth/email-already-in-use": "Já existe uma conta com este e-mail.",
        "auth/invalid-email": "O e-mail introduzido não é válido.",
        "auth/weak-password": "A palavra-passe é fraca. Usa pelo menos 6 caracteres.",
        "auth/invalid-credential": "E-mail ou palavra-passe incorretos.",
        "auth/user-not-found": "E-mail ou palavra-passe incorretos.",
        "auth/wrong-password": "E-mail ou palavra-passe incorretos.",
        "auth/too-many-requests": "Demasiadas tentativas. Tenta novamente daqui a alguns minutos.",
        "auth/network-request-failed": "Sem ligação à internet. Verifica a tua rede e tenta de novo.",
        "auth/popup-closed-by-user": "A janela do Google foi fechada antes de terminar.",
        "auth/cancelled-popup-request": "A janela do Google foi fechada antes de terminar.",
        "auth/popup-blocked": "O navegador bloqueou a janela do Google. Permite pop-ups e tenta de novo.",
        "permission-denied": "Sem permissão para guardar os dados. Verifica as regras do Firestore."
    };
    return mensagens[erro.code] || "Ocorreu um erro. Tenta novamente.";
}

export function mostrarMensagem(elemento, texto, tipo = "erro") {
    elemento.textContent = texto;
    elemento.className = "mensagem " + tipo;
}

// Cria o documento do utilizador na primeira vez (e-mail ou Google)
export async function criarPerfilSeNaoExistir(user, extra = {}) {
    const ref = doc(db, "utilizadores", user.uid);
    const existente = await getDoc(ref);
    if (existente.exists()) return false;

    await setDoc(ref, {
        nome: extra.nome || user.displayName || "",
        email: user.email || "",
        telefone: extra.telefone || "",
        plano: "gratuito",
        perfilCompleto: false,
        criadoEm: serverTimestamp()
    });
    return true;
}
