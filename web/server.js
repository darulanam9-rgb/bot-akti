// web/server.js
const express  = require("express");
const cors     = require("cors");
const path     = require("path");
const fs       = require("fs");
const { prosespesan } = require("./logic");

const app      = express();
const PORT     = process.env.PORT || 3000;
const BASE_DIR = process.env.BASE_DIR || "C:\\WA_BOT2";

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// ── Helper JSON ──────────────────────────────────────────
function readJson(file, fallback) {
  try {
    const full = path.join(BASE_DIR, file);
    if (!fs.existsSync(full)) return fallback;
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch { return fallback; }
}

function writeJson(file, data) {
  try {
    const full = path.join(BASE_DIR, file);
    const dir  = path.dirname(full);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp  = full + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, full);
  } catch (err) {
    console.error("writeJson error:", err.message);
    throw err;
  }
}

// ── Helper: simpan riwayat chat ──────────────────────────
function simpanRiwayatChat(pesan, balasan, sumber) {
  try {
    const riwayat = readJson("chat_history.json", []);
    riwayat.push({
      id      : Date.now(),
      waktu   : new Date().toISOString(),
      sumber  : sumber || "web",   // "web" atau "whatsapp"
      pesan,
      balasan
    });
    // Simpan maksimal 500 riwayat terakhir
    if (riwayat.length > 500) riwayat.splice(0, riwayat.length - 500);
    writeJson("chat_history.json", riwayat);
  } catch (err) {
    console.error("simpanRiwayatChat error:", err.message);
  }
}

// ── API: PING ─────────────────────────────────────────────
app.get("/api/ping", (req, res) => {
  res.json({ status: "ok", waktu: new Date().toISOString() });
});

// ── API: CHAT ─────────────────────────────────────────────
app.post("/api/chat", async (req, res) => {
  const { pesan } = req.body;
  if (!pesan || typeof pesan !== "string" || !pesan.trim()) {
    return res.status(400).json({ error: "Pesan tidak boleh kosong." });
  }
  try {
    const balasan = await prosespesan(pesan.trim());
    // Simpan ke riwayat
    simpanRiwayatChat(pesan.trim(), balasan, "web");
    res.json({ balasan });
  } catch (err) {
    console.error("API chat error:", err.message);
    res.status(500).json({ error: "Terjadi kesalahan server." });
  }
});

// ── API: RIWAYAT CHAT ─────────────────────────────────────
app.get("/api/chat/history", (req, res) => {
  const riwayat = readJson("chat_history.json", []);
  const limit   = parseInt(req.query.limit) || 100;
  const sumber  = req.query.sumber; // filter opsional: "web" atau "whatsapp"

  let hasil = riwayat;
  if (sumber) hasil = hasil.filter(r => r.sumber === sumber);

  // Kembalikan yang terbaru dulu
  res.json(hasil.slice(-limit).reverse());
});

app.delete("/api/chat/history", (req, res) => {
  writeJson("chat_history.json", []);
  res.json({ success: true, message: "Riwayat chat berhasil dihapus." });
});

// ── API: TARGETS ──────────────────────────────────────────
app.get("/api/targets", (req, res) => {
  const data = readJson("broadcast_targets.json", { admins: [], targets: [] });
  res.json(data);
});

app.post("/api/targets/add", (req, res) => {
  const { nama, nomor } = req.body;
  if (!nama || !nomor) return res.status(400).json({ error: "Nama dan nomor wajib diisi." });
  if (!/^\d{10,15}$/.test(nomor)) return res.status(400).json({ error: "Format nomor salah (10-15 digit)." });

  const data = readJson("broadcast_targets.json", { admins: [], targets: [] });
  if (data.targets.find(t => t.nomor === nomor)) {
    return res.status(400).json({ error: "Nomor sudah terdaftar." });
  }
  data.targets.push({ nama, nomor });
  writeJson("broadcast_targets.json", data);
  res.json({ success: true, message: `${nama} (${nomor}) berhasil ditambahkan.` });
});

app.post("/api/targets/remove", (req, res) => {
  const { nomor } = req.body;
  if (!nomor) return res.status(400).json({ error: "Nomor wajib diisi." });

  const data   = readJson("broadcast_targets.json", { admins: [], targets: [] });
  const before = data.targets.length;
  data.targets = data.targets.filter(t => t.nomor !== nomor);
  if (data.targets.length === before) return res.status(404).json({ error: "Nomor tidak ditemukan." });
  writeJson("broadcast_targets.json", data);
  res.json({ success: true });
});

// ── API: BROADCAST (via bridge file ke bot WA) ────────────
app.post("/api/broadcast", async (req, res) => {
  const { pesan } = req.body;
  if (!pesan || !pesan.trim()) return res.status(400).json({ error: "Pesan tidak boleh kosong." });

  const data    = readJson("broadcast_targets.json", { admins: [], targets: [] });
  const targets = data.targets || [];

  if (targets.length === 0) {
    return res.json({ berhasil: 0, gagal: 0, total: 0, pesan: "Tidak ada target terdaftar." });
  }

  // Tulis perintah broadcast ke file bridge
  // Bot WA akan membaca file ini dan mengirimkan pesan
  const broadcastJob = {
    id      : `web_${Date.now()}`,
    pesan   : pesan.trim(),
    waktu   : new Date().toISOString(),
    status  : "pending",   // "pending" | "processing" | "done"
    hasil   : null
  };
  writeJson("broadcast_queue.json", broadcastJob);

  // Tunggu bot WA memproses (polling maksimal 60 detik)
  const startTime = Date.now();
  const TIMEOUT   = 60000; // 60 detik
  const POLL_MS   = 1000;  // cek tiap 1 detik

  while (Date.now() - startTime < TIMEOUT) {
    await new Promise(r => setTimeout(r, POLL_MS));
    const job = readJson("broadcast_queue.json", {});
    if (job.id === broadcastJob.id && job.status === "done") {
      return res.json(job.hasil);
    }
  }

  // Timeout — bot WA mungkin tidak aktif, laporkan ke client
  return res.status(202).json({
    warning : "Bot WhatsApp tidak merespons dalam 60 detik.",
    info    : "Pastikan bot WhatsApp (index.js) sedang berjalan.",
    total   : targets.length,
    berhasil: 0,
    gagal   : targets.length
  });
});

// ── API: STATUS BOT WA ────────────────────────────────────
// Bot WA akan update file ini setiap kali aktif (heartbeat)
app.get("/api/wa-status", (req, res) => {
  const status = readJson("wa_status.json", { connected: false, lastSeen: null });
  const isOnline = status.lastSeen &&
    (Date.now() - new Date(status.lastSeen).getTime() < 30000); // 30 detik
  res.json({ ...status, online: isOnline });
});

// ── API: DATA KUSTOM ──────────────────────────────────────
// Struktur data_custom.json:
// { "bem": { "nama": "BEM", "deskripsi": "...", "items": [{...}] }, ... }

function readCustom() {
  return readJson("data_custom.json", {});
}
function writeCustom(data) {
  writeJson("data_custom.json", data);
}

// GET semua kategori
app.get("/api/data-kustom", (req, res) => {
  res.json(readCustom());
});

// POST buat kategori baru (admin.html POST ke /api/data-kustom)
app.post("/api/data-kustom", (req, res) => {
  const { nama, deskripsi } = req.body;
  if (!nama || !nama.trim()) return res.status(400).json({ error: "Nama kategori wajib diisi." });
  const data = readCustom();
  const key  = nama.trim().toLowerCase().replace(/\s+/g, "_");
  if (data[key]) return res.status(400).json({ error: "Kategori sudah ada." });
  data[key] = { nama: nama.trim(), deskripsi: deskripsi || "", items: [] };
  writeCustom(data);
  res.json({ success: true, key, message: `Kategori "${nama}" berhasil dibuat.` });
});

// DELETE hapus kategori (admin.html: DELETE /api/data-kustom/:key)
app.delete("/api/data-kustom/:key", (req, res) => {
  const { key } = req.params;
  const data = readCustom();
  if (!data[key]) return res.status(404).json({ error: "Kategori tidak ditemukan." });
  delete data[key];
  writeCustom(data);
  res.json({ success: true });
});

// POST tambah item (admin.html: POST /api/data-kustom/:key/items)
app.post("/api/data-kustom/:key/items", (req, res) => {
  const { key } = req.params;
  const { item } = req.body; // object langsung
  if (!item || Object.keys(item).length === 0) {
    return res.status(400).json({ error: "Isi minimal satu field." });
  }
  const data = readCustom();
  if (!data[key]) return res.status(404).json({ error: "Kategori tidak ditemukan." });
  data[key].items.push(item);
  writeCustom(data);
  res.json({ success: true, message: "Item berhasil ditambahkan." });
});

// DELETE hapus item (admin.html: DELETE /api/data-kustom/:key/items/:idx)
app.delete("/api/data-kustom/:key/items/:idx", (req, res) => {
  const { key, idx } = req.params;
  const data = readCustom();
  if (!data[key]) return res.status(404).json({ error: "Kategori tidak ditemukan." });
  const i = parseInt(idx);
  if (isNaN(i) || i < 0 || i >= data[key].items.length) {
    return res.status(400).json({ error: "Index tidak valid." });
  }
  data[key].items.splice(i, 1);
  writeCustom(data);
  res.json({ success: true });
});

// ── START ─────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`✅ Web server berjalan di http://localhost:${PORT}`);
  console.log(`📊 Admin dashboard  → http://localhost:${PORT}/admin`);
});