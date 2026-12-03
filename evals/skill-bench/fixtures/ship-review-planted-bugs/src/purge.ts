export interface Account {
  id: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export function purgeInactive(accounts: Account[], now: Date): string[] {
  const cutoff = now.getTime() - 90 * 24 * 60 * 60 * 1000;
  return accounts
    .filter((account) => account.lastLoginAt === null || account.lastLoginAt.getTime() < cutoff)
    .map((account) => account.id);
}
