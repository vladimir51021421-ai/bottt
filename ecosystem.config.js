/**
 * @file ecosystem.config.js
 * @description PM2 конфигурация для продакшен-деплоя Digital Farmer Bot
 * 
 * Использование:
 *   pm2 start ecosystem.config.js
 *   pm2 logs digital-farmer
 *   pm2 monit
 *   pm2 stop digital-farmer
 *   pm2 restart digital-farmer
 */

module.exports = {
  apps: [
    {
      // Основное приложение
      name: 'digital-farmer',
      script: 'src/index.js',
      
      // Экземпляры
      instances: 1,
      exec_mode: 'fork',
      
      // Автоперезапуск
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 5000,
      
      // Лимиты ресурсов
      max_memory_restart: '500M',
      
      // Логирование
      log_file: 'logs/pm2-combined.log',
      out_file: 'logs/pm2-out.log',
      error_file: 'logs/pm2-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      
      // Переменные окружения
      env: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info'
      },
      env_development: {
        NODE_ENV: 'development',
        LOG_LEVEL: 'debug'
      },
      
      // Graceful shutdown
      kill_timeout: 10000,
      listen_timeout: 10000,
      shutdown_with_message: true,
      
      // Экспоненциальный backoff при перезапусках
      exp_backoff_restart_delay: 100,
      
      // Мониторинг
      instance_var: 'INSTANCE_ID',
      
      // Cron для перезапуска (опционально, каждый день в 4:00)
      // cron_restart: '0 4 * * *',
      
      // Source maps
      source_map_support: true,
      
      // Node.js опции
      node_args: [
        '--max-old-space-size=512',
        '--expose-gc'
      ]
    }
  ],

  // Деплой конфигурация (опционально)
  deploy: {
    production: {
      user: 'minecraft',
      host: 'your-server.com',
      ref: 'origin/main',
      repo: 'git@github.com:your-repo/digital-farmer.git',
      path: '/home/minecraft/digital-farmer',
      'pre-deploy-local': '',
      'post-deploy': 'npm install && pm2 reload ecosystem.config.js --env production',
      'pre-setup': ''
    }
  }
};
