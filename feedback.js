// Formulário "Ajude-nos a melhorar" (index.html): grava cada mensagem na colecção "feedback" do Firestore.
// Quem lê as mensagens és tu, no painel do Firebase (as regras não deixam ninguém ler pelo site).

import { auth } from "./firebase-config.js";
import { db } from "./firebase-db.js";
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const form = document.getElementById("form-feedback");

if (form) {
    const botao = document.getElementById("btn-feedback");
    const estado = document.getElementById("feedback-estado");
    const CHAVE_ULTIMO_ENVIO = "ei_feedback_ultimo";
    const ESPERA_MS = 60 * 1000; // 1 mensagem por minuto, por navegador

    function mostrar(texto, tipo) {
        estado.textContent = texto;
        estado.className = tipo || "";
    }

    function esperarAinda() {
        try {
            const ultimo = Number(localStorage.getItem(CHAVE_ULTIMO_ENVIO)) || 0;
            return Date.now() - ultimo < ESPERA_MS;
        } catch {
            return false;
        }
    }

    form.addEventListener("submit", async (evento) => {
        evento.preventDefault();

        // Robôs preenchem o campo escondido: fingimos que correu bem e não guardamos nada
        if (form.elements["website"].value.trim() !== "") {
            form.reset();
            mostrar("Obrigado pelo seu feedback!", "ok");
            return;
        }

        const tipo = form.elements["tipo-feedback"].value;
        const mensagem = form.elements["mensagem"].value.trim();
        const email = form.elements["email"].value.trim();

        if (!tipo) {
            mostrar("Escolha o tipo de feedback.", "erro");
            return;
        }
        if (mensagem.length < 5) {
            mostrar("Escreva uma mensagem um pouco mais completa.", "erro");
            return;
        }
        if (esperarAinda()) {
            mostrar("Já enviou uma mensagem agora mesmo. Aguarde um minuto para enviar outra.", "erro");
            return;
        }

        botao.disabled = true;
        botao.textContent = "A enviar...";
        mostrar("", "");

        try {
            // Espera o Firebase saber se há sessão iniciada (para guardar o UID, se existir)
            try { await auth.authStateReady(); } catch { /* sem problema: envia como anónimo */ }

            const documento = {
                tipo,
                mensagem,
                estado: "nova",
                criadoEm: serverTimestamp()
            };
            if (email) documento.email = email;
            if (auth.currentUser) documento.uid = auth.currentUser.uid;

            await addDoc(collection(db, "feedback"), documento);

            try { localStorage.setItem(CHAVE_ULTIMO_ENVIO, String(Date.now())); } catch { /* ignora */ }
            form.reset();
            mostrar("Mensagem enviada. Obrigado por nos ajudar a melhorar!", "ok");
        } catch (erro) {
            console.error("Erro ao enviar feedback:", erro);
            mostrar("Não foi possível enviar agora. Verifique a ligação e tente outra vez.", "erro");
        } finally {
            botao.disabled = false;
            botao.textContent = "Enviar feedback";
        }
    });
}
