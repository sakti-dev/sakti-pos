import { A } from "@solidjs/router";
import { FiChevronRight, FiUserPlus, FiUserX } from "solid-icons/fi";
import { createResource, For, Show } from "solid-js";
import { Button } from "~/components/ui/button";
import { getStaff } from "~/db/staff";
import type { StaffRole } from "~/lib/auth/pin";
import { ROLE_LABELS } from "~/lib/auth/roles";
import { currentUserRole } from "~/lib/auth/session";
import { CardDesc, CardTitle, SectionCard } from "./primitives";

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join("");
}

function roleLabel(role: string): string {
  return ROLE_LABELS[role as StaffRole] ?? role;
}

export function SectionTeams() {
  const role = currentUserRole();

  return (
    <Show
      fallback={
        <SectionCard>
          <CardTitle>Kasir & Tim</CardTitle>
          <CardDesc>Hanya pemilik toko yang dapat mengelola tim.</CardDesc>
          <div class="flex items-center gap-3 rounded-xl bg-danger/10 px-4 py-3">
            <FiUserX class="h-5 w-5 shrink-0 text-danger" />
            <p class="text-body-sm text-danger">
              Akses ditolak — masuk sebagai pemilik toko untuk mengelola
              anggota.
            </p>
          </div>
        </SectionCard>
      }
      when={role === "owner"}
    >
      <TeamManager />
    </Show>
  );
}

function TeamManager() {
  const [members] = createResource(getStaff, {
    initialValue: [],
  });

  return (
    <SectionCard>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Kasir & Tim</CardTitle>
          <CardDesc>
            Kelola anggota tim dan hak akses mereka di perangkat kasir.
          </CardDesc>
        </div>
        <A href="/setting/teams/new">
          <Button type="button">
            <FiUserPlus aria-hidden="true" class="h-4 w-4" />
            Tambah Anggota
          </Button>
        </A>
      </div>

      <Show
        fallback={
          <div class="flex flex-col gap-2">
            <For each={[1, 2, 3]}>
              {() => (
                <div class="flex items-center gap-3.5 rounded-2xl border border-border bg-muted px-4 py-3.5">
                  <div class="h-[38px] w-[38px] shrink-0 animate-pulse rounded-full bg-border" />
                  <div class="flex flex-1 flex-col gap-1.5">
                    <div class="h-3.5 w-28 animate-pulse rounded-full bg-border" />
                    <div class="h-2.5 w-20 animate-pulse rounded-full bg-border" />
                  </div>
                </div>
              )}
            </For>
          </div>
        }
        when={!members.loading}
      >
        <Show
          fallback={
            <div class="flex flex-col items-center gap-2 rounded-2xl border border-border border-dashed px-4 py-8 text-center">
              <FiUserPlus class="h-6 w-6 text-faint-foreground" />
              <p class="font-semibold text-body-sm text-foreground">
                Belum ada anggota tim
              </p>
              <p class="max-w-[36ch] text-caption text-muted-foreground">
                Tambahkan kasir pertama Anda — mereka langsung muncul di
                perangkat kasir dan bisa masuk dengan PIN.
              </p>
            </div>
          }
          when={members().length > 0}
        >
          <div class="flex flex-col gap-2">
            <For each={members()}>
              {(member) => (
                <A
                  class="flex items-center gap-3.5 rounded-2xl border border-border bg-muted px-4 py-3.5 transition-colors hover:border-primary/40"
                  href={`/setting/teams/${member.id}`}
                >
                  <div class="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-accent-soft font-bold font-display text-body-sm text-primary">
                    {initialsOf(member.name)}
                  </div>

                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span
                        classList={{
                          "truncate font-semibold text-body-sm": true,
                          "text-foreground": member.isActive,
                          "text-faint-foreground": !member.isActive,
                        }}
                      >
                        {member.name}
                      </span>
                      <span class="shrink-0 font-mono text-caption text-muted-foreground" />
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-1.5">
                      <span class="rounded-full bg-accent/15 px-2 py-0.5 font-semibold text-caption-sm text-primary dark:bg-accent dark:text-accent-foreground">
                        {roleLabel(member.role)}
                      </span>
                      <Show when={!member.pin}>
                        <span class="rounded-full bg-status-warning/15 px-2 py-0.5 font-medium text-caption-sm text-status-warning">
                          Belum aktif
                        </span>
                      </Show>
                      <Show
                        when={
                          !!member.staffInviteExpiresAt &&
                          new Date(member.staffInviteExpiresAt).getTime() >
                            Date.now()
                        }
                      >
                        <span class="rounded-full bg-info/10 px-2 py-0.5 font-medium text-caption-sm text-info">
                          Undangan aktif
                        </span>
                      </Show>
                      <Show when={!member.isActive}>
                        <span class="rounded-full bg-danger/10 px-2 py-0.5 font-semibold text-caption-sm text-danger">
                          Nonaktif
                        </span>
                      </Show>
                    </div>
                  </div>

                  <FiChevronRight
                    aria-hidden="true"
                    class="h-4 w-4 shrink-0 text-faint-foreground"
                  />
                </A>
              )}
            </For>
            <Show
              when={members().length === 1 && members()[0]?.role === "owner"}
            >
              <p class="px-1 text-caption text-muted-foreground">
                Ini akun Anda. Tambahkan anggota agar kasir dan supervisor Anda
                muncul di sini.
              </p>
            </Show>
          </div>
        </Show>
      </Show>
    </SectionCard>
  );
}
