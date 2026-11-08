import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import type { AiDb, ToolContext } from "./context";
import type { ClassifierPort } from "./loop";
import { type RequestDataDeps, runRequestData } from "./request-data";

/**
 * The GLM-callable snap subagent (design D3 v2).
 *
 * Tool description is LOAD-BEARING: it teaches GLM how to phrase the
 * `request` so the snap classifier (calibrated on short, specific,
 * self-contained Indonesian data questions) routes it correctly. The
 * evals (scripts/eval-request.ts) assert GLM actually produces such
 * requests — if you touch this description, re-run that eval.
 */
export function createRequestDataTool(deps: RequestDataDeps) {
  return createTool({
    id: "request-data",
    description: `Ambil data bisnis toko (penjualan, produk terlaris, stok menipis, kas shift, dompet, resep masakan tersimpan) dari database.

ATURAN PENULISAN 'request':
- Tulis dalam Bahasa Indonesia, satu kalimat, HANYA tentang satu kebutuhan data.
- Sebutkan entitas secara SPESIFIK dan LENGKAP (nama produk persis seperti di percakapan, tanpa kata ganti seperti "yang tadi").
- Sebutkan metrik yang jelas: total penjualan, rincian per metode pembayaran, produk terlaris, stok menipis, saldo dompet, selisih kas shift, tren per jam/hari, penjualan per kategori, pengeluaran.
- JANGAN menyertakan pertanyaan opini, sapaan, atau konteks lain — hanya permintaan data mentahnya.
- Jika butuh beberapa data berbeda, panggil tool ini beberapa kali (satu kebutuhan per panggilan).
- Untuk rentang tanggal SPESIFIK (contoh: "1 sampai 15 Oktober"), isi parameter from dan to (format YYYY-MM-DD) selain menuliskannya di request.

Contoh request yang baik:
- "total penjualan hari ini"
- "penjualan produk Ayam Bawang Putih semua waktu" (ANGKA PENJUALAN satu produk spesifik)
- "daftar produk terlaris minggu ini" (PERINGKAT semua produk)
- "stock yang menipis saat ini"

Contoh request yang BURUK:
- "gimana menurutmu penjualan produk ayam bawang putih?" (ada opini)
- "penjualan produk itu" (kata ganti, tidak spesifik)

BEDAKAN tiga kebutuhan berbeda:
- Angka penjualan SATU produk tertentu → "penjualan produk <nama produk>" (isi filter dengan nama produknya)
- Peringkat produk terlaris → "daftar produk terlaris <periode>" (tanpa filter)
- Resep masakan yang TERSIMPAN (bahan resep, isi resep, batch plan) → "resep <nama resep> berisi bahan apa saja" (isi filter dengan nama resepnya). Resep = data yang disimpan user di kalkulator resep, BUKAN pertanyaan penjualan.
Jangan tukar-dua: nama produk spesifik bukan pertanyaan peringkat; resep tersimpan bukan angka penjualan.`,
    inputSchema: z.object({
      request: z
        .string()
        .describe(
          "Permintaan data spesifik dalam Bahasa Indonesia: metrik + entitas + periode, satu kalimat, tanpa kata ganti."
        ),
      from: z
        .string()
        .optional()
        .describe("Tanggal mulai rentang kustom, format YYYY-MM-DD."),
      to: z
        .string()
        .optional()
        .describe(
          "Tanggal akhir rentang kustom (inklusif), format YYYY-MM-DD."
        ),
      filter: z
        .string()
        .optional()
        .describe(
          "Kata kunci untuk mempersempit data (mis. nama resep atau nama produk) — WAJIB jika request menanyakan satu resep atau satu produk tertentu. Kosongkan untuk permintaan agregat/peringkat."
        ),
    }),
    execute: async (inputData: {
      request: string;
      from?: string;
      to?: string;
      filter?: string;
    }) =>
      runRequestData(deps, {
        request: inputData.request,
        ...(inputData.from && inputData.to
          ? { from: inputData.from, to: inputData.to }
          : {}),
        ...(inputData.filter ? { filter: inputData.filter } : {}),
      }),
  });
}

/** Re-export for the route's per-request deps assembly. */
export type { AiDb, ClassifierPort, RequestDataDeps, ToolContext };
