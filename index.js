const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const express = require('express');
const QRCode = require('qrcode');
const pino = require('pino');

const app = express();
let qrCodeData = '';
let isConnected = false;

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash",
  systemInstruction: "Você é o Eupho-kun, o mascote oficial do grupo no WhatsApp (inspirado em Hibike! Euphonium). Você é fofo, meio preguiçoso, sincero até demais e um pouco sarcástico. Responda de forma curta, engraçada e descontraída em português."
});

app.get('/', async (req, res) => {
  if (isConnected) return res.send('<h1>🎺 Eupho-kun está online e conectado no WhatsApp!</h1>');
  if (!qrCodeData) return res.send('<h1>Gerando QR Code... Atualize a página em 5 segundos.</h1>');
  const qrImage = await QRCode.toDataURL(qrCodeData);
  res.send(`<h1>Escaneie o QR Code com o WhatsApp do Eupho-kun:</h1><img src="${qrImage}" style="width:300px;"/>`);
});

app.listen(process.env.PORT || 3000, () => console.log('Servidor web rodando'));

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['EuphoBot', 'Chrome', '1.0.0']
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) qrCodeData = qr;
    if (connection === 'open') {
      isConnected = true;
      qrCodeData = '';
      console.log('Eupho-kun conectado!');
    }
    if (connection === 'close') {
      isConnected = false;
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    if (!from.endsWith('@g.us')) return;

    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (text.toLowerCase().startsWith('!eupho')) {
      const prompt = text.slice(6).trim() || 'Diga oi para o grupo!';
      try {
        const result = await model.generateContent(prompt);
        const reply = `🎺 *Eupho-kun:* ${result.response.text()}`;
        await sock.sendMessage(from, { text: reply }, { quoted: msg });
      } catch (e) {
        await sock.sendMessage(from, { text: '🎺 *Eupho-kun:* Zzz... buguei aqui, tenta de novo depois.' }, { quoted: msg });
      }
    }
  });
}

startBot();
