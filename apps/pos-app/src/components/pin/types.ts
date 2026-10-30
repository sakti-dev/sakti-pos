export interface PinUser {
  /** False while the account has no PIN yet (belum aktif — needs activation). */
  readonly hasPin: boolean;
  readonly id: string;
  readonly initials: string;
  readonly name: string;
  readonly role: string;
  readonly venue: string;
}
