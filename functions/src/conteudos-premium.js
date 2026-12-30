'use strict';

const crypto = require('node:crypto');
const payload = require('./conteudos-premium.enc.json');

function carregarConteudosPremium(chaveHex) {
  if (typeof chaveHex !== 'string' || !/^[a-f0-9]{64}$/i.test(chaveHex)) {
    throw new Error('A chave de protecção dos conteúdos Premium não está configurada.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(chaveHex, 'hex'), Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const texto = Buffer.concat([decipher.update(Buffer.from(payload.data, 'base64')), decipher.final()]).toString('utf8');
  return JSON.parse(texto);
}

module.exports = { carregarConteudosPremium };
