import { Title } from "@solidjs/meta";
import { For } from "solid-js";

const sections = [
  {
    heading: "Tentang kebijakan ini",
    paragraphs: [
      "Kebijakan ini disusun mengikuti Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP). Dalam kebijakan ini, kami adalah pengendali data pribadi untuk layanan yang berjalan di umkm-smart.hieka.id dan aplikasi UMKM Smart.",
      "Singkatnya: data hanya dipakai untuk menjalankan layanan kasir dan manajemen tokomu.",
    ],
  },
  {
    heading: "Data yang kami kumpulkan",
    paragraphs: [
      "Data akun. Untuk masuk, kamu menggunakan akun Google. Dari proses itu kami menerima nama, alamat email, dan foto profil akunmu.",
      "Data toko. Saat kamu menjalankan toko, kami menyimpan data yang kamu masukkan sendiri: produk dan bahan, transaksi penjualan, stok, resep, laporan, serta data pembeli yang kamu pilih untuk catat (misalnya nama atau nomor telepon untuk pesanan antar).",
      "Data teknis. Setiap permintaan ke server kami tercatat dalam log: waktu, alamat IP, jenis perangkat dan browser, serta status permintaan, untuk keamanan dan diagnosis gangguan.",
      "Izin perangkat. Aplikasi meminta izin kamera untuk memindai QRIS dan barcode produk, serta izin penyimpanan untuk fitur yang membutuhkannya. Kamu dapat menolak izin ini, dengan konsekuensi fitur terkait tidak berfungsi.",
    ],
  },
  {
    heading: "Dasar pemrosesan data",
    paragraphs: [
      "Sesuai UU PDP, kami memproses data pribadimu dengan dasar: pelaksanaan kewajiban kontrak (menjalankan layanan yang kamu pakai), kepentingan sah (keamanan, pencegahan penyalahgunaan, perbaikan gangguan), persetujuan (untuk pemrosesan di luar kebutuhan inti, dan dapat ditarik kapan pun), dan pemenuhan kewajiban hukum.",
    ],
  },
  {
    heading: "Cara kami menggunakan data",
    paragraphs: [
      "Data akun dipakai untuk mengenali toko dan akunmu saat masuk. Data toko dipakai untuk menjalankan fitur yang kamu gunakan: kasir, stok, laporan, dan asisten AI yang menjawab pertanyaan dari database tokomu sendiri. Data teknis dipakai untuk keamanan dan diagnosis gangguan.",
      "Kami tidak menjual data kamu, tidak memakainya untuk iklan, dan tidak menggunakannya untuk melatih model apa pun.",
    ],
  },
  {
    heading: "Penyimpanan dan keamanan",
    paragraphs: [
      "Data disimpan pada infrastruktur cloud (Cloudflare dan Turso) dengan koneksi terenkripsi. Akses ditata per toko: data satu toko tidak dapat dibaca oleh toko lain. Kredensial akses layanan dipisah sesuai perannya, dan koneksi ke database bisnis dari layanan analitik bersifat hanya-baca.",
    ],
  },
  {
    heading: "Berbagi dengan pihak ketiga",
    paragraphs: [
      "Kami tidak membagikan data kepada pihak ketiga kecuali sebagai bagian dari menjalankan layanan: Google untuk proses masuk, dan penyedia infrastruktur (Cloudflare, Turso) yang menyimpan data atas nama kami. Mereka tidak berhak memakai data untuk tujuan lain.",
      "Penggunaan data dari Google API oleh UMKM Smart mengikuti Kebijakan Data Pengguna Layanan Google, termasuk batasan penggunaan terbatas: data dari Google API tidak dipakai untuk iklan dan tidak dipindahkan ke pihak yang tidak mematuhi kebijakan tersebut.",
    ],
  },
  {
    heading: "Cookie",
    paragraphs: [
      "Situs ini hanya menggunakan penyimpanan fungsional yang diperlukan agar layanan bekerja. Tidak ada cookie iklan atau pelacakan.",
    ],
  },
  {
    heading: "Retensi dan penghapusan",
    paragraphs: [
      "Data toko disimpan selama akunmu aktif. Kamu dapat menghapus data lewat fitur yang tersedia di aplikasi, mencabut akses UMKM Smart dari halaman keamanan akun Google-mu, atau meminta penghapusan penuh lewat email. Kami mengeksekusi permintaan penghapusan dalam waktu paling lama 30 hari; salinan cadangan dihapus secara berkala setelahnya.",
    ],
  },
  {
    heading: "Hak kamu sebagai subjek data",
    paragraphs: [
      "Sesuai UU PDP, kamu berhak: mengakses dan mendapatkan salinan data pribadimu, meminta koreksi data yang tidak lengkap atau tidak akurat, meminta penghapusan, membatasi pemrosesan tertentu, menerima data dalam format yang umum dipakai (portabilitas), menolak pemrosesan tertentu, dan menarik persetujuan tanpa memengaruhi sahnya pemrosesan sebelumnya.",
      "Untuk menggunakan hak-hak ini, kirim permintaan ke email kontak di bawah. Kami merespons paling lama 30 hari dan dapat meminta verifikasi identitas untuk melindungi datamu.",
    ],
  },
  {
    heading: "Anak di bawah umur",
    paragraphs: [
      "Layanan ini tidak ditujukan untuk anak di bawah 18 tahun. Kami tidak dengan sengaja mengumpulkan data anak di bawah umur; bila hal itu terjadi, hubungi kami untuk penghapusan.",
    ],
  },
  {
    heading: "Perubahan kebijakan",
    paragraphs: [
      "Jika kebijakan ini berubah, kami memperbarui halaman ini beserta tanggal di bawah. Perubahan yang bersifat material diberitahukan paling lambat 14 hari sebelum berlaku, lewat aplikasi atau email.",
    ],
  },
];

export default function Privasi() {
  return (
    <main>
      <Title>Kebijakan Privasi UMKM Smart</Title>
      <section class="bg-stone">
        <div class="mx-auto max-w-[1200px] px-6 py-16">
          <h1 class="font-bold font-display text-4xl tracking-tight md:text-5xl">
            Kebijakan Privasi
          </h1>
          <p class="mt-3 text-moss">Terakhir diperbarui: 8 November 2026</p>
        </div>
      </section>
      <article class="prose-id mx-auto max-w-[1200px] px-6 py-16">
        <p>
          Kebijakan ini menjelaskan data apa yang dikumpulkan UMKM Smart, untuk
          apa, dan bagaimana kamu dapat mengontrolnya. Singkatnya: data hanya
          dipakai untuk menjalankan layanan kasir dan manajemen tokomu.
        </p>
        <For each={sections}>
          {(section) => (
            <section class="mt-12">
              <h2 class="font-bold font-display text-2xl tracking-tight">
                {section.heading}
              </h2>
              <For each={section.paragraphs}>
                {(paragraph) => <p class="mt-4 text-moss">{paragraph}</p>}
              </For>
            </section>
          )}
        </For>
        <section class="mt-12">
          <h2 class="font-bold font-display text-2xl tracking-tight">Kontak</h2>
          <p class="mt-4 text-moss">
            Pertanyaan atau permintaan terkait data:{" "}
            <a
              class="text-canopy underline underline-offset-4"
              href="mailto:support@hieka.id"
            >
              support@hieka.id
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
