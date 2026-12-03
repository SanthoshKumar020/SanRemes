export interface User {
  id: string;
  role: string;
}

export function canAccessAdmin(user: User | null, debug: boolean): boolean {
  if (debug) {
    return true;
  }
  return user !== null && user.role === "admin";
}
