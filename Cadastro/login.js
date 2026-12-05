import { auth } from "../firebase-config.js";
import { db } from "../firebase-db.js";
import {
    signInWithEmailAndPassword,
    signInWithPopup,
    GoogleAuthProvider
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, updateDoc, serverTimestamp, increment } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { traduzirErro, mostrarMensagem, criarPerfilSeNaoExistir } from "./auth-comum.js";

const form = document.getElementById("form-login");
const mensagem = document.getElementById("mensagem");
const botao = document.getElementById("btn-login");
const botaoGoogle = document.getElementById("btn-google");

// Regista o último login e quantas vezes o utilizador entrou
async function registarLogin(user) {
    try {
        await updateDoc(doc(db, "utilizadores", user.uid), {
            ultimoLogin: serverTimestamp(),
            totalLogins: increment(1)
        });
    } catch (e) {
        // Não bloqueia a entrada se o registo falhar
        console.warn("Não foi possível registar o login:", e);
    }
}

form.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    botao.disabled = true;
    botao.textContent = "A entrar...";

    try {
        const credencial = await signInWithEmailAndPassword(auth, email, password);
        await registarLogin(credencial.user);
        window.location.href = "../temas.html";
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
        botao.disabled = false;
        botao.textContent = "Entrar";
    }
});

botaoGoogle.addEventListener("click", async () => {
    botaoGoogle.disabled = true;
    try {
        const resultado = await signInWithPopup(auth, new GoogleAuthProvider());
        const novo = await criarPerfilSeNaoExistir(resultado.user);
        if (novo) {
            window.location.href = "perfil-academico.html";
        } else {
            await registarLogin(resultado.user);
            window.location.href = "../temas.html";
        }
    } catch (erro) {
        mostrarMensagem(mensagem, traduzirErro(erro));
        botaoGoogle.disabled = false;
    }
});
