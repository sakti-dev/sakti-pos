# @repo/api-client

Typed fetch client for the umkm-hotspot `/api/v1` endpoints.

- `apps/portals` uses this for the claim flow.
- Third parties can build custom tenant portals with just this package + a static host: decode a claim URL, render their own split UI, call `client.split()`.

Design note: the claim flow intentionally needs nothing server-side beyond the public API — that is what makes custom portals possible.
