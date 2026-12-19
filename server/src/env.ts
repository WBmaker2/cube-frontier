export interface Env {
  ALLOWED_ORIGIN: string;
  ADMIN_PASSWORD_HASH?: string;
  WORLD: DurableObjectNamespace;
  LOBBY: DurableObjectNamespace;
}
