const int = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export type Config = ReturnType<typeof loadConfig>;
/** Toda la configuración sale del entorno y tiene valor por defecto. */
export function loadConfig(env: Record<string, string | undefined> = process.env) {
  return {
    port: int(env['PORT'], 4500),
    dataDir: env['DATA_DIR'] || './data',
    staticDir: env['STATIC_DIR'] || '../frontend/dist/frontend/browser',
    /** Entrada aparte para el túnel de internet. Sin ella no se abre. No se publica en la red: solo debe llegar a ella el túnel. */
    publicPort: int(env['PUBLIC_PORT'], 0),
    // De quién se cree la cabecera X-Forwarded-*. Por defecto, de nadie: quien pudiera falsificar su dirección se saltaría los límites.
    trustProxy: (env['TRUST_PROXY'] ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    adminUsername: env['ADMIN_USERNAME'] || 'admin',
    adminPassword: env['ADMIN_PASSWORD'] || '',
    signupsPerHour: int(env['SIGNUPS_PER_HOUR'], 10),
    usagePerHour: int(env['USAGE_PER_HOUR'], 120),
    /** Por dirección de origen. En un restaurante, toda la mesa puede compartir la misma. */
    requestsPerMinute: int(env['REQUESTS_PER_MINUTE'], 3000),
    /** Cambios por persona. */
    writesPerMinute: int(env['WRITES_PER_MINUTE'], 240),
    /** La base no crece más: que nadie pueda llenar el disco del servidor. */
    maxDbMb: int(env['MAX_DB_MB'], 1024),
    /** Dónde pedir que se lea un grupo de Tricount: la puerta. Vacío, no se puede importar. */
    tricountUrl: env['TRICOUNT_URL'] || '',
    /** Dónde preguntar a cuánto está una moneda. Si no se dice, a la misma puerta. */
    ratesUrl: env['RATES_URL'] ?? env['TRICOUNT_URL'] ?? '',
    /** A qué servidores se puede avisar de los cambios, separados por comas: `http://equipo:puerto`. Vacío, a ninguno. Los avisos los lleva la puerta, que tiene su propia lista. */
    hooksTo: env['HOOKS_TO'] ?? '',
    hooksUrl: env['HOOKS_URL'] ?? env['TRICOUNT_URL'] ?? '',
    /** Lo pone la imagen al construirse: la aplicación de Android lo compara con el suyo para avisar de que hay otra versión. */
    apkCode: int(env['APK_CODE'], 0),
    backupsKept: int(env['MIGRATION_BACKUPS'], 5),
  };
}
