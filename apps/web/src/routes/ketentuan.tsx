import { Title } from "@solidjs/meta";
import { For } from "solid-js";

const sections = [
  {
    heading: "Layanan",
    paragraphs: [
      "UMKM Smart menyediakan aplikasi kasir dan manajemen toko yang berjalan di perangkat Android dengan sinkronisasi data melalui server kami, termasuk fitur laporan dan asisten AI yang menjawab pertanyaan dari data toko sendiri.",
      "Fitur dapat berkembang dari waktu ke waktu. Perubahan yang bersifat material terhadap inti layanan akan kami beritahukan.",
    ],
  },
  {
    heading: "Akun",
    paragraphs: [
      "Untuk menggunakan UMKM Smart kamu masuk dengan akun Google. Kamu bertanggung jawab menjaga keamanan akun tersebut dan untuk semua aktivitas yang terjadi di bawah akunmu, termasuk keputusan menambahkan staf ke toko.",
      "Satu akun dapat mengelola toko; peran di dalam toko (pemilik, supervisor, kasir) ditetapkan oleh pemilik toko.",
    ],
  },
  {
    heading: "Data toko",
    paragraphs: [
      "Data yang kamu masukkan (produk, transaksi, stok, resep, laporan) tetap milikmu. Kami memprosesnya hanya untuk menjalankan layanan dan memberimu akses kembali kapan pun.",
      "Sinkronisasi dan cadangan adalah bagian dari layanan, tetapi bukan jaminan bebas dari kehilangan data. Simpan catatan penting di luar sistem bila bisnismu menuntutnya.",
    ],
  },
  {
    heading: "Batasan penggunaan",
    paragraphs: [
      "Kamu dilarang menggunakan UMKM Smart untuk aktivitas melanggar hukum, mencoba mengakses data toko lain, mengganggu infrastruktur layanan, atau menyalin bagian layanan tanpa izin.",
    ],
  },
  {
    heading: "Ketersediaan dan perubahan",
    paragraphs: [
      "Kami berupaya menjaga layanan tersedia, tetapi layanan disediakan apa adanya dan dapat berubah atau dihentikan. Perubahan yang bersifat material akan diberitahukan terlebih dahulu.",
    ],
  },
  {
    heading: "Pengakhiran",
    paragraphs: [
      "Kamu dapat berhenti menggunakan UMKM Smart kapan pun. Kami dapat menangguhkan atau mengakhiri akun yang melanggar ketentuan ini. Setelah pengakhiran, data toko akan dihapus sesuai Kebijakan Privasi.",
    ],
  },
  {
    heading: "Penafian dan batasan tanggung jawab",
    paragraphs: [
      "Layanan disediakan tanpa jaminan tersirat, termasuk kelayakan untuk tujuan tertentu. Sejauh diizinkan hukum, tanggung jawab kami atas kerugian apa pun yang timbul dari penggunaan layanan dibatasi pada jumlah yang kamu bayarkan kepada kami dalam 12 bulan terakhir.",
    ],
  },
  {
    heading: "Hukum yang berlaku",
    paragraphs: ["Ketentuan ini tunduk pada hukum Republik Indonesia."],
  },
];

export default function Ketentuan() {
  return (
    <main>
      <Title>Syarat &amp; Ketentuan UMKM Smart</Title>
      <section class="bg-stone">
        <div class="mx-auto max-w-[1200px] px-6 py-16">
          <h1 class="font-bold font-display text-4xl tracking-tight md:text-5xl">
            Syarat &amp; Ketentuan
          </h1>
          <p class="mt-3 text-moss">Terakhir diperbarui: 8 November 2026</p>
        </div>
      </section>
      <article class="prose-id mx-auto max-w-[1200px] px-6 py-16">
        <p>
          Dengan menggunakan UMKM Smart kamu menyetujui ketentuan di bawah ini.
          Baca bersama Kebijakan Privasi kami.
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
            Pertanyaan tentang ketentuan ini:{" "}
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
