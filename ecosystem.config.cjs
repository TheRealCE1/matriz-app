// Configuración de PM2 de la Matriz de Habilidades (mismo esquema que portalRH).
//   pm2 start ecosystem.config.cjs                    → producción
//   pm2 start ecosystem.config.cjs --env staging      → pruebas (variables de env_staging)
//   pm2 reload matriz-habilidades                       → reinicio ordenado
//   pm2 logs matriz-habilidades                         → logs (rotación: ver README → pm2-logrotate)
// Un solo proceso (fork), no cluster: SQLite admite un escritor a la vez y el rate limit vive en
// memoria del proceso. Para uso interno un proceso sobra.
// PM2 exige CommonJS en este archivo.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'matriz-habilidades',
      cwd: path.join(__dirname, 'backend'),
      script: 'src/server.ts',
      // Explícito: PM2 asociaría .ts a ts-node; Node ≥ 22.18 ejecuta TypeScript de forma nativa.
      interpreter: 'node',
      // Las variables de cada servidor viven en backend/.env (no se versiona). Las de abajo tienen
      // prioridad sobre las del archivo.
      interpreter_args: '--disable-warning=ExperimentalWarning --env-file=.env',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      // Una importación del Excel completo llega a ~400 MB por unos segundos (exceljs carga el libro).
      max_memory_restart: '800M',
      // Cierre ordenado: SIGINT → termina peticiones en curso y cierra la BD; si no, SIGKILL a los 15 s.
      kill_timeout: 15000,
      time: true,
      out_file: path.join(__dirname, 'logs', 'matriz.out.log'),
      error_file: path.join(__dirname, 'logs', 'matriz.err.log'),
      // Servidor eslv00010 por HTTP directo (http://10.239.16.85:3013): tienen prioridad sobre backend/.env.
      env: {
        NODE_ENV: 'production',
        HOST: '10.239.16.85',
        PORT: '3013',
        COOKIE_SECURE: 'false',
        // Descomenta si se usa una CA corporativa para algo que la requiera:
        // NODE_EXTRA_CA_CERTS: '/etc/ssl/certs/ca-corporativa.pem',
      },
      env_staging: {
        NODE_ENV: 'production',
        HOST: '10.239.16.85',
        PORT: '3013',
        COOKIE_SECURE: 'false',
        LOG_LEVEL: 'debug',
      },
    },
  ],
};
