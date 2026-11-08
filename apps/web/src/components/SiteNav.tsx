import { A } from "@solidjs/router";

export default function SiteNav() {
  return (
    <header class="border-line border-b bg-parchment">
      <nav
        aria-label="Navigasi situs"
        class="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-6"
      >
        <A
          aria-label="UMKM Smart, beranda"
          class="font-bold font-display text-lg tracking-tight"
          href="/"
        >
          UMKM Smart<span class="text-lime">.</span>
        </A>
        <div class="flex items-center gap-6 text-[15px] text-moss">
          <A class="hover:text-canopy active:text-canopy" href="/privasi">
            Privasi
          </A>
          <A class="hover:text-canopy active:text-canopy" href="/ketentuan">
            Ketentuan
          </A>
          <a
            class="rounded-sm bg-canopy px-4 py-2 text-parchment hover:bg-canopy-hover active:bg-canopy-active"
            href="mailto:support@hieka.id"
          >
            Kontak
          </a>
        </div>
      </nav>
    </header>
  );
}
