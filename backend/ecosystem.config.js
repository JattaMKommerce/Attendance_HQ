// PM2 process file for a VPS / cloud server: `pm2 start ecosystem.config.js --env production`
// Runs one API process per CPU core and restarts any that crash or leak memory.
// Only instance 0 runs database migrations and the daily schedulers (see src/server.js).
module.exports = {
  apps: [
    {
      name: 'jmk-hrms-api',
      script: 'src/server.js',
      cwd: __dirname,
      instances: process.env.WEB_CONCURRENCY || 'max',
      exec_mode: 'cluster',
      max_memory_restart: '700M',
      kill_timeout: 10000,
      listen_timeout: 15000,
      exp_backoff_restart_delay: 200,
      merge_logs: true,
      time: true,
      env_production: {
        NODE_ENV: 'production',
        // Each instance opens its own pool: keep instances x DB_CONNECTION_LIMIT below MySQL max_connections.
        DB_CONNECTION_LIMIT: 20
      }
    }
  ]
};
