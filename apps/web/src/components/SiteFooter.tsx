import { A } from "@solidjs/router";

export default function SiteFooter() {
  return (
    <footer class="border-line border-t">
      <div class="mx-auto flex max-w-[1200px] flex-col gap-6 px-6 py-10 md:flex-row md:items-center md:justify-between">
        <p class="font-bold font-display text-lg">
          UMKM Smart<span class="text-lime">.</span>
        </p>
        <nav aria-label="Tautan legal" class="flex gap-6 text-[15px] text-moss">
          <A class="hover:text-canopy active:text-canopy" href="/">
            Beranda
          </A>
          <A class="hover:text-canopy active:text-canopy" href="/privasi">
            Kebijakan Privasi
          </A>
          <A class="hover:text-canopy active:text-canopy" href="/ketentuan">
            Syarat &amp; Ketentuan
          </A>
          <a
            class="hover:text-canopy active:text-canopy"
            href="mailto:support@hieka.id"
          >
            support@hieka.id
          </a>
        </nav>
      </div>
      <div class="mx-auto max-w-[1200px] px-6 pb-8 text-fern text-sm">
        <p>© 2026 UMKM Smart. Dibangun di Indonesia.</p>
      </div>
    </footer>
  );
}
