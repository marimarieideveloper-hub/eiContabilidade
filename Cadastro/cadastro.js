import { auth } from "../firebase-config.js";
import {
    createUserWithEmailAndPassword,
    updateProfile,
    signInWithPopup,
    GoogleAuthProvider
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { traduzirErro, mostrarMensagem, criarPerfilSeNaoExistir } from "./auth-comum.js";

const form = document.getElementById("form-cadastro");
const mensagem = document.getElementById("mensagem");
const botao = document.getElementById("btn-cadastro");
const botaoGoogle = document.getElementById("btn-google");

form.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const nome = document.getElementById("nome").value.trim();
    const email = document.getElementById("email").value.trim();
    const telefone = document.getElementById("telefone").value.trim();
    const password = document.getElementById("password").value;
    const confirmar = document.getElementById("confirmar-password").value;

    if (password.length < 6) {
        mostrarMensagem(mensagem, "A palavra-passe deve ter pelo menos 6 caracteres.");
        return;
    }
    if (password !== confirmar) {
        mostrarMensagem(mensagem, "As palavras-passe não coincidem.");
        return;
    }

    botao.disabled = true;
    botao.textContent = "A criar conta...";

    try {
        const credencial = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(credencial.user, { displayName: nome });
        await criarPerfilSeNaoExistir(credencial.user, { nome, telefone });
        window.location.href = "perfil-academico.html";
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
        botao.disabled = false;
        botao.textContent = "Criar conta";
    }
});

botaoGoogle.addEventListener("click", async () => {
    botaoGoogle.disabled = true;
    try {
        const resultado = await signInWithPopup(auth, new GoogleAuthProvider());
        const novo = await criarPerfilSeNaoExistir(resultado.user);
        window.location.href = novo ? "perfil-academico.html" : "../temas.html";
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
        botaoGoogle.disabled = false;
    }
});
