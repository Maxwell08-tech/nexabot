const express = require('express');
const fs = require('fs');
const path = require('path');
const {
  default: makeWASocket,
  useMultiFileAuthState
} = require('@whiskeysockets/baileys');

const app = express();
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, 'public')));

const sessions = {};

app.post('/generate-code', async (req, res) => {
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ success: false });
  }

  const sessionPath = `./sessions/${phoneNumber}`;
  if (!fs.existsSync(sessionPath)) {
    fs.mkdirSync(sessionPath, { recursive: true });
  }

  const { state, saveCreds } = await useMultiFileAuthState(sessionPath);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false
  });

  sock.ev.on('creds.update', saveCreds);

  try {
    const code = await sock.requestPairingCode(phoneNumber);

    sessions[phoneNumber] = {
      ready: false,
      sessionBase64: null
    };

    sock.ev.on('connection.update', (update) => {
      if (update.connection === 'open') {
        const credsPath = path.join(sessionPath, 'creds.json');

        if (fs.existsSync(credsPath)) {
          const data = fs.readFileSync(credsPath);
          const base64 = Buffer.from(data).toString('base64');

          sessions[phoneNumber].ready = true;
          sessions[phoneNumber].sessionBase64 = base64;
        }
      }
    });

    res.json({
      success: true,
      pairingCode: code
    });

  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/session/:number', (req, res) => {
  const data = sessions[req.params.number];

  if (data && data.ready) {
    return res.json({
      success: true,
      sessionBase64: data.sessionBase64
    });
  }

  res.json({ success: false });
});

app.listen(3000, () => {
  console.log('🚀 Nexa Generator Running');
});
