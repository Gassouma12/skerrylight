/** Something the player should hear about. */
export class Refusal extends Error {
  code: string; status: number;
  constructor(code: string, message: string, status = 409) { super(message); this.code = code; this.status = status; }
}
/** A verified player, and the only door to the database. */
export interface Caller { user: string; ip: string; rpc: <T>(name: string, args: Record<string, unknown>) => Promise<T> }
