const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require("@whiskeysockets/baileys");
const axios = require("axios");
const qrcode = require("qrcode-terminal");

// ================================
// 🤖 Fungsi kirim ke Ollama AI
// ================================
async function askAI(userMessage) {
    try {
        console.log("🧠 Mengirim ke Ollama...");
        const response = await axios.post("http://localhost:11434/api/generate", {
            model: "llama3",
            prompt: userMessage,
            stream: false
        }, { timeout: 60000 });

        return response.data.response || "Maaf, AI tidak merespons.";
    } catch (err) {
        console.error("❌ Ollama error:", err.message);
        return "Maaf, AI sedang tidak bisa diakses. Pastikan Ollama berjalan.";
    }
}

// ================================
// 🚀 Fungsi utama bot
// ================================
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState("auth");

    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        browser: ["WA-AI-Bot", "Chrome", "124.0.0"],
        defaultQueryTimeoutMs: undefined
    });

    // ================================
    // 📡 Handle koneksi
    // ================================
    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        // Tampilkan QR code di terminal
        if (qr) {
            console.log("\n📱 Scan QR code ini dengan WhatsApp kamu:\n");
            qrcode.generate(qr, { small: true });
            console.log("\n➡️  WhatsApp > Perangkat Tertaut > Tautkan Perangkat > Scan QR\n");
        }

        if (connection === "open") {
            console.log("✅ BOT BERHASIL TERHUBUNG KE WHATSAPP!");
        }

        if (connection === "close") {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log("❌ Koneksi terputus. Kode:", statusCode);

            if (statusCode === DisconnectReason.loggedOut) {
                console.log("🚪 Bot logout. Hapus folder auth dan restart.");
            } else {
                console.log("🔄 Reconnecting dalam 5 detik...");
                setTimeout(startBot, 5000);
            }
        }
    });

    sock.ev.on("creds.update", saveCreds);

    // ================================
    // 📩 Handle pesan masuk
    // ================================
    sock.ev.on("messages.upsert", async ({ messages, type }) => {
        if (type !== "notify") return;

        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        // Ambil teks pesan
        const text =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            "";

        if (!text) return;

        const sender = msg.key.remoteJid;
        const senderName = msg.pushName || "User";

        console.log(`\n📩 Pesan dari ${senderName}: ${text}`);

        // Kirim status "mengetik"
        await sock.sendPresenceUpdate("composing", sender);

        // Dapatkan jawaban dari AI
        const reply = await askAI(text);

        // Kirim balasan
        await sock.sendMessage(sender, {
            text: reply
        }, { quoted: msg });

        console.log(`✅ Balasan terkirim ke ${senderName}`);
    });
}

// ================================
// ▶️ Jalankan bot
// ================================
console.log("🚀 BOT STARTING...");
console.log("📌 Pastikan Ollama sudah berjalan: ollama run llama3");
console.log("─────────────────────────────────────────");
startBot();