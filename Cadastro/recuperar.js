import { auth } from "../firebase-config.js";
import { sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { traduzirErro, mostrarMensagem } from "./auth-comum.js";

const form = document.getElementById("form-recuperar");
const mensagem = document.getElementById("mensagem");
const botao = document.getElementById("btn-recuperar");

form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const email = document.getElementById("email").value.trim();

    botao.disabled = true;
    botao.textContent = "A enviar...";

    try {
        await sendPasswordResetEmail(auth, email);
        mostrarMensagem(mensagem, "Se existir uma conta com este e-mail, enviámos um link para redefinires a palavra-passe. Verifica também a pasta de spam.", "sucesso");
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
    }
    botao.disabled = false;
    botao.textContent = "Enviar link";
});
