const int = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export type Config = ReturnType<typeof loadConfig>;
/** Toda la configuración sale del entorno y tiene valor por defecto. */
export function loadConfig(env: Record<string, string | undefined> = process.env) {
  return {
    port: int(env['PORT'], 4500),
    dataDir: env['DATA_DIR'] || './data',
    staticDir: env['STATIC_DIR'] || '../frontend/dist/frontend/browser',
    // Solo se cree la cabecera X-Forwarded-* si llega del propio equipo o de la red interna de Docker (el túnel).
    // Un cliente no puede falsificar su IP para saltarse los límites.
    trustProxy: (env['TRUST_PROXY'] ?? '127.0.0.1/8,172.16.0.0/12').split(',').map((x) => x.trim()).filter(Boolean),
    adminUsername: env['ADMIN_USERNAME'] || 'admin',
    adminPassword: env['ADMIN_PASSWORD'] || '',
    signupsPerHour: int(env['SIGNUPS_PER_HOUR'], 10),
    usagePerHour: int(env['USAGE_PER_HOUR'], 120),
    backupsKept: int(env['MIGRATION_BACKUPS'], 5),
  };
}
