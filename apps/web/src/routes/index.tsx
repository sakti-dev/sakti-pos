import { Title } from "@solidjs/meta";
import { A } from "@solidjs/router";
import { For } from "solid-js";

const jobs = [
  {
    name: "Kasir",
    line: "Transaksi tunai dan QRIS, struk digital, langkah pembayaran yang pendek.",
  },
  {
    name: "Stok",
    line: "Katalog produk dan bahan; kartu stok bergerak sendiri setiap ada transaksi.",
  },
  {
    name: "Laporan",
    line: "Penjualan per hari dan per outlet, terbaca tanpa rekap manual.",
  },
  {
    name: "Asisten AI",
    line: "Tanya data toko dengan bahasa biasa; jawabannya datang dari database-mu sendiri.",
  },
];

export default function Home() {
  return (
    <main>
      <Title>UMKM Smart, kasir pintar untuk tokomu</Title>
      <section class="bg-linear-to-b from-banner-from to-banner-to text-parchment">
        <div class="mx-auto flex max-w-[1200px] flex-col gap-6 px-6 py-20 md:py-28">
          <h1 class="max-w-3xl font-bold font-display text-5xl leading-[1.05] tracking-tight md:text-7xl">
            Kasir tenang untuk tokomu
          </h1>
          <p class="max-w-xl text-lg text-parchment/85 md:text-xl">
            UMKM Smart merapikan penjualan, stok, dan laporan tokomu dari satu
            aplikasi.
          </p>
          <div class="flex flex-wrap items-center gap-4 pt-2">
            <a
              class="rounded-sm bg-lime px-6 py-3 font-semibold text-canopy hover:brightness-105 active:brightness-95"
              href="mailto:support@hieka.id?subject=Coba%20UMKM%20Smart"
            >
              Coba UMKM Smart
            </a>
            <A
              class="text-parchment/80 underline underline-offset-4 hover:text-parchment"
              href="/privasi"
            >
              Cara kami mengelola data
            </A>
          </div>
        </div>
      </section>

      <section class="mx-auto max-w-[1200px] px-6 py-20">
        <h2 class="font-bold font-display text-3xl tracking-tight md:text-4xl">
          Yang dikerjakan UMKM Smart
        </h2>
        <div class="mt-10 divide-y divide-line border-line border-y">
          <For each={jobs}>
            {(job) => (
              <div class="grid gap-2 py-7 md:grid-cols-[220px_1fr] md:gap-8">
                <h3 class="font-bold font-display text-2xl">{job.name}</h3>
                <p class="max-w-[68ch] text-moss">{job.line}</p>
              </div>
            )}
          </For>
        </div>
      </section>

      <section class="bg-stone">
        <div class="mx-auto max-w-[1200px] px-6 py-20">
          <p class="max-w-4xl font-bold font-display text-3xl leading-snug tracking-tight md:text-5xl">
            Uang masuk, uang keluar: semua terbaca dalam satu pandang.
          </p>
        </div>
      </section>

      <section class="mx-auto max-w-[1200px] px-6 py-20">
        <div class="grid gap-10 md:grid-cols-2">
          <h2 class="font-bold font-display text-3xl tracking-tight md:text-4xl">
            Datamu milik tokomu
          </h2>
          <div class="flex flex-col gap-4 text-moss">
            <p>
              Masuk lewat akun Google, data toko tersimpan terpisah per toko,
              dan koneksi terenkripsi. Kami tidak menjual data, dan tidak
              menggunakannya di luar layanan ini.
            </p>
            <p>
              Rinciannya ada di{" "}
              <A
                class="text-canopy underline underline-offset-4"
                href="/privasi"
              >
                Kebijakan Privasi
              </A>{" "}
              dan{" "}
              <A
                class="text-canopy underline underline-offset-4"
                href="/ketentuan"
              >
                Syarat &amp; Ketentuan
              </A>
              .
            </p>
          </div>
        </div>
      </section>

      <section class="border-line border-t">
        <div class="mx-auto flex max-w-[1200px] flex-col gap-4 px-6 py-16">
          <h2 class="font-bold font-display text-3xl tracking-tight">
            Coba di tokomu
          </h2>
          <p class="max-w-[60ch] text-moss">
            Ceritakan toko kamu, dan kami siapkan UMKM Smart untuk dicoba
            langsung di kasir.
          </p>
          <a
            class="mt-2 w-fit rounded-sm bg-canopy px-6 py-3 font-semibold text-parchment hover:bg-canopy-hover active:bg-canopy-active"
            href="mailto:support@hieka.id?subject=Coba%20UMKM%20Smart"
          >
            Hubungi kami
          </a>
        </div>
      </section>
    </main>
  );
}
