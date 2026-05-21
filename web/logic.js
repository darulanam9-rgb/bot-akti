// web/logic.js
const fs = require("fs");
const path = require("path");
const Groq = require("groq-sdk");

const BASE_DIR = process.env.BASE_DIR || "C:\\WA_BOT2";
const GROQ_API_KEY = process.env.GROQ_API_KEY || null;
const groq = GROQ_API_KEY ? new Groq({ apiKey: GROQ_API_KEY }) : null;

function safeReadJson(relPath, fallback) {
  try {
    const full = path.join(BASE_DIR, relPath);
    if (!fs.existsSync(full)) return fallback;
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch { return fallback; }
}

function loadMahasiswa()   { return safeReadJson("mahasiswa.json", []); }
function loadOrg()         { return safeReadJson("organisasi.json", {}); }
function loadDataKustom()  { return safeReadJson("data_custom.json", {}); }

// Cari di data kustom (BEM, UKM, dll yang dibuat dari dashboard)
function cariDataKustom(pesan) {
  const data = loadDataKustom();
  const p    = pesan.toLowerCase().trim();
  if (!data || Object.keys(data).length === 0) return null;

  // Cek apakah pesan menyebut nama kategori
  for (const key of Object.keys(data)) {
    const kategori = data[key];
    const namaKat  = (kategori.nama || key).toLowerCase();

    // Cocok nama kategori — tampilkan semua item
    if (p.includes(namaKat) || p.includes(key)) {
      if (!kategori.items || kategori.items.length === 0) {
        return `Data ${kategori.nama || key}:\nBelum ada data tersedia.`;
      }
      const deskripsi = kategori.deskripsi ? `${kategori.deskripsi}\n\n` : "";
      const list = kategori.items.map((item, i) => {
        const baris = Object.entries(item).map(([k, v]) => `  ${k}: ${v}`).join("\n");
        return `${i + 1}.\n${baris}`;
      }).join("\n\n");
      return `📋 ${kategori.nama || key}\n\n${deskripsi}${list}`;
    }

    // Cari di dalam item-item kategori
    if (kategori.items && kategori.items.length > 0) {
      const cocok = kategori.items.filter(item =>
        Object.values(item).some(v => String(v).toLowerCase().includes(p))
      );
      if (cocok.length > 0) {
        const list = cocok.map((item, i) => {
          const baris = Object.entries(item).map(([k, v]) => `  ${k}: ${v}`).join("\n");
          return `${i + 1}.\n${baris}`;
        }).join("\n\n");
        return `📋 Hasil dari ${kategori.nama || key}:\n\n${list}`;
      }
    }
  }
  return null;
}

function cariMahasiswa(pesan) {
  const data = loadMahasiswa();
  const p = pesan.toLowerCase().trim();

  if (/^\d{7}$/.test(p)) {
    const h = data.find(m => m.nim === p);
    return h ? `Nama : ${h.nama}\nNIM  : ${h.nim}\nGrup : ${h.grup}` : null;
  }

  const grupMatch = p.match(/grup\s+([a-h][12]?)/);
  if (grupMatch) {
    const grup = grupMatch[1].toUpperCase();
    const h = data.filter(m => m.grup === grup);
    return h.length > 0
      ? `Mahasiswa Grup ${grup}:\n` + h.map((m, i) => `${i+1}. ${m.nama} (${m.nim})`).join("\n")
      : null;
  }

  const h = data.filter(m => m.nama.toLowerCase().includes(p));
  if (h.length === 1) return `Nama : ${h[0].nama}\nNIM  : ${h[0].nim}\nGrup : ${h[0].grup}`;
  if (h.length > 1)  return `Ditemukan ${h.length} mahasiswa:\n` + h.map(m => `- ${m.nama} (NIM: ${m.nim}, Grup: ${m.grup})`).join("\n");
  return null;
}

function cariOrganisasi(pesan) {
  const org = loadOrg();
  const p = pesan.toLowerCase();
  if (!org || Object.keys(org).length === 0) return null;

  if (p.includes("sejarah") || p.includes("tentang akti")) {
    const s = org.sejarah || {};
    const fakta = s.fakta || {};
    return `Sejarah AKTI:\n\n${s.deskripsi || "-"}\n\nFakta:\n- Mahasiswa: ${fakta.mahasiswa || "-"}\n- Alumni: ${fakta.alumni || "-"}\n- Luas Kampus: ${fakta.luas_kampus || "-"}\n- Luas Asrama: ${fakta.luas_asrama || "-"}\n- Program Studi: ${fakta.program_studi || "-"}`;
  }
  if (p.includes("visi") || p.includes("misi")) {
    const vm = org.visi_misi || { visi: "-", misi: [] };
    return `Visi:\n${vm.visi}\n\nMisi:\n` + (vm.misi || []).map((m, i) => `${i+1}. ${m}`).join("\n");
  }
  if (p.includes("keunggulan")) return `Keunggulan AKTI:\n` + (org.keunggulan || []).map((k, i) => `${i+1}. ${k}`).join("\n");
  if (p.includes("inovasi"))    return `Inovasi AKTI:\n`    + (org.inovasi    || []).map((v, i) => `${i+1}. ${v}`).join("\n");

  if (p.includes("fasilitas")) {
    const f = org.fasilitas;
    if (!f) return "Data fasilitas tidak tersedia.";
    if (p.includes("asrama"))  return `Fasilitas Asrama:\n\n${f.asrama?.deskripsi || "-"}\n\n` + (f.asrama?.list || []).map((x, i) => `${i+1}. ${x}`).join("\n");
    if (p.includes("kampus") || p.includes("gedung")) return `Fasilitas Kampus:\n\n${f.kampus?.deskripsi || "-"}\n\n` + (f.kampus?.list || []).map((x, i) => `${i+1}. ${x}`).join("\n");
    if (p.includes("lab") || p.includes("laboratorium")) return `Fasilitas Laboratorium:\n\n${f.laboratorium?.deskripsi || "-"}\n\n` + (f.laboratorium?.list || []).map((x, i) => `${i+1}. ${x}`).join("\n");
    return `Fasilitas AKTI:\n\nKetik untuk detail:\n- fasilitas asrama\n- fasilitas kampus\n- fasilitas laboratorium`;
  }

  if (p.includes("prodi") || p.includes("program studi") || p.includes("jurusan")) {
    return `Program Studi AKTI:\n` + (org.program_studi || []).map(ps =>
      `- ${ps.jenjang} ${ps.kepanjangan} (${ps.nama})\n  Kaprodi: ${ps.kaprodi}`
    ).join("\n");
  }

  if (p.includes("kontak") || p.includes("alamat") || p.includes("telepon") || p.includes("email") || p.includes("website")) {
    const k = org.kontak || {};
    return `Kontak AKTI:\nAlamat : ${k.alamat || "-"}\nTelepon: ${k.telepon || "-"}\nEmail  : ${k.email || "-"}\nWebsite: ${k.website || "-"}`;
  }

  const semua = [
    ...(org.pimpinan  || []),
    ...(org.manajemen || []),
    ...(org.senat     || []),
    ...(org.yayasan   || []),
    ...(org.dosen_tpmo   || []).map(x => ({ ...x, jabatan: "Dosen TPMO" })),
    ...(org.dosen_topkr4 || []).map(x => ({ ...x, jabatan: "Dosen TOPKR4" }))
  ];

  const cariNama = semua.filter(x => (x.nama || "").toLowerCase().includes(p));
  if (cariNama.length === 1) return `Nama    : ${cariNama[0].nama}\nJabatan : ${cariNama[0].jabatan}`;
  if (cariNama.length > 1)  return cariNama.map(x => `- ${x.nama} (${x.jabatan})`).join("\n");

  const cariJabatan = semua.filter(x => (x.jabatan || "").toLowerCase().includes(p));
  if (cariJabatan.length === 1) return `Jabatan : ${cariJabatan[0].jabatan}\nNama    : ${cariJabatan[0].nama}`;
  if (cariJabatan.length > 1)  return cariJabatan.map(x => `- ${x.jabatan}: ${x.nama}`).join("\n");

  if (p.includes("struktur") || p.includes("organisasi akti")) {
    return `Struktur Organisasi AKTI:\n\n` +
      `PIMPINAN:\n`   + (org.pimpinan  || []).map(x => `- ${x.jabatan}: ${x.nama}`).join("\n") +
      `\n\nMANAJEMEN:\n`+ (org.manajemen || []).map(x => `- ${x.jabatan}: ${x.nama}`).join("\n") +
      `\n\nSENAT:\n`   + (org.senat     || []).map(x => `- ${x.jabatan}: ${x.nama}`).join("\n") +
      `\n\nYAYASAN:\n` + (org.yayasan   || []).map(x => `- ${x.jabatan}: ${x.nama}`).join("\n");
  }

  return null;
}

async function tanyaAI(pertanyaan) {
  if (!groq) return "Maaf, fitur AI tidak tersedia (API key belum diset).";
  try {
    const completion = await groq.chat.completions.create({
      messages: [
        { role: "system", content: "Kamu adalah asisten bot kampus AKTI. Jawab singkat, jelas, bahasa Indonesia." },
        { role: "user", content: pertanyaan }
      ],
      model: "llama-3.1-8b-instant",
      max_tokens: 500
    });
    return completion.choices[0].message.content;
  } catch (err) {
    console.error("Error AI:", err.message);
    return "Maaf, AI sedang tidak tersedia.";
  }
}

async function prosespesan(pesan) {
  const p = pesan.toLowerCase().trim();

  if (["menu", "help", "halo", "hai", "hello"].includes(p)) {
    // Ambil daftar kategori kustom untuk ditampilkan di menu
    const dataKustom = loadDataKustom();
    const kustom = Object.values(dataKustom).map(k => `- ${k.nama || k}`).join("\n");
    const kustomMenu = kustom ? `\nDATA LAINNYA:\n${kustom}\n` : "";
    return (
      "Selamat datang di Bot AKTI!\n\n" +
      "INFO AKTI:\n- sejarah\n- visi misi\n- keunggulan\n- inovasi\n- prodi\n- fasilitas\n- kontak\n\n" +
      "ORGANISASI:\n- struktur akti\n- pimpinan\n- manajemen\n- dosen\n- senat\n- yayasan\n\n" +
      "MAHASISWA:\n- Ketik NIM (contoh: 3255301)\n- Ketik nama (contoh: Adit)\n- Ketik: grup A1\n\n" +
      "AI:\n- ai [pertanyaan] (contoh: ai apa itu algoritma?)" +
      kustomMenu
    );
  }

  if (p.startsWith("ai ")) {
    const pertanyaan = pesan.slice(3).trim();
    if (!pertanyaan) return "Contoh: ai Apa itu algoritma?";
    return await tanyaAI(pertanyaan);
  }

  const jawaban = cariMahasiswa(pesan) || cariOrganisasi(pesan) || cariDataKustom(pesan);
  return jawaban || "Maaf, data tidak ditemukan.\n\nKetik menu untuk panduan.";
}

module.exports = { prosespesan };