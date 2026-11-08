import { Title } from "@solidjs/meta";
import { For } from "solid-js";

const sections = [
  {
    heading: "Data yang kami kumpulkan",
    paragraphs: [
      "UMKM Smart adalah aplikasi kasir dan manajemen toko. Untuk menggunakannya, kamu masuk menggunakan akun Google. Dari proses itu kami menerima nama, alamat email, dan foto profil akunmu.",
      "Saat kamu menjalankan toko di UMKM Smart, kami menyimpan data yang kamu masukkan sendiri: data produk dan bahan, transaksi penjualan, stok, resep, dan laporan yang dihasilkan darinya. Kami tidak mengumpulkan data lain dari perangkatmu di luar yang diperlukan aplikasi berjalan.",
    ],
  },
  {
    heading: "Cara kami menggunakan data",
    paragraphs: [
      "Data akun dipakai untuk mengenali toko dan akunmu saat masuk. Data toko dipakai untuk menjalankan fitur yang kamu gunakan: kasir, stok, laporan, dan asisten AI yang menjawab pertanyaan dari database tokomu sendiri.",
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
    heading: "Retensi dan penghapusan",
    paragraphs: [
      "Data toko disimpan selama akunmu aktif. Kamu dapat menghapus data lewat fitur yang tersedia di aplikasi, mencabut akses UMKM Smart dari halaman keamanan akun Google-mu, atau meminta penghapusan penuh lewat email. Kami mengeksekusi permintaan penghapusan dalam waktu paling lama 30 hari.",
    ],
  },
  {
    heading: "Perubahan kebijakan",
    paragraphs: [
      "Jika kebijakan ini berubah, kami memperbarui halaman ini beserta tanggal di bawah, dan memberi tahu perubahan yang bersifat material lewat aplikasi atau email.",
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
