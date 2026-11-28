# Variant Picker Round-Trip — Product Form Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal (agreed with user):**
1. Kartu Varian di form produk = **display-only** (grup nempel + opsi + harga, readonly) + tombol [Edit] per grup + [+ Varian] picker.
2. [+ Varian] = PickerField kaya kategori (dialog + search): grup cocok → tap = nempel; nama baru → **navigate ke `/catalog/variant/new`** (nama ke-prefill, auto-attach ke produk) → Simpan → **balik ke form produk dengan semua state terjaga** + grup nempel.
3. [Edit] per grup → `/catalog/variant/:id` → balik dengan refetch.
4. **Tab Varian di katalog DIHAPUS** (komponen list-nya juga); route form varian tetap (dia jadi satu-satunya editor).

**Key mechanisms:**
- **Draft store** (`src/pages/catalog/product-form-draft.ts`): snapshot seluruh state form produk saat unmount; restore saat mount ADD mode JIKA ada pendingAttach (berarti balik dari form varian). Foto (blob) aman karena referensinya disimpan.
- **PendingAttach** (modul sama): id grup yang baru dibuat di form varian → diambil form produk saat restore.
- **Variant form**: baca `?forProduct=<id>&name=<q>` → prefill nama + preselect produk; setelah create → setPendingAttach + navigate ke `/catalog/product/new`.
- Edit mode: round-trip tanpa draft (field re-hydrate dari DB; perubahan tersimpan sebelum round-trip aman).

---

### Task 1: Draft store + pending-attach module
- `product-form-draft.ts`: `saveProductFormDraft(draft)`, `takeProductFormDraft()`, `setPendingAttach(groupId)`, `takePendingAttach()`.

### Task 2: Wire draft ke ProductFormPage
- onCleanup: save snapshot (semua signal + attachedGroups + photo + recipeRows) hanya saat ADD mode.
- Mount: jika ADD mode && takePendingAttach() → restore draft + setAttachedGroups(pending, true).

### Task 3: Kartu Varian display-only + picker dialog
- Hapus field/dialog search-or-create dari kartu (pake state baru minimal).
- Daftar grup nempel: nama + meta + opsi + harga + [Edit] → `/catalog/variant/:id`.
- Tombol [+ Varian] → dialog picker: search, tap = nempel/lepas (dialog tetap), `+ Buat grup "<q>"` → navigate variant/new dengan `forProduct` (kalau ada id produk) + `name=<q>` + `return=product`.

### Task 4: Variant form — prefill, auto-attach, balik
- Params: `forProduct`, `name`, `return=product`.
- Prefill nama; hydration produk: preselect forProduct.
- Save create: setPendingAttach(group id); jika `return=product` → navigate(`/catalog/product/new`).
- Save edit (`/catalog/variant/:id` dengan `forProduct`): tetap simpan link produk; balik ke `/catalog/product/:forProduct`.

### Task 5: Hapus tab Varian katalog
- `catalog/index.tsx`: buang tab varian + whitelist `?tab=varian`.
- Hapus `catalog/components/variant-tab.tsx`.
- Route form varian TETAP.

### Task 6: Tests + sweep + commit + build + install
- Full vitest + tsc. Commit. Build APK, install ke device yang nyambung.
