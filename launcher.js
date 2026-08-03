#!/usr/bin/env node

/**
 * @file launcher.js
 * @description Интерактивный CLI-лаунчер для Digital Farmer Bot
 * Запуск: node launcher.js
 */

import readline from 'readline';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, 'config', 'settings.json');
const ENV_PATH = path.join(__dirname, '.env');

// ANSI цвета
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgGreen: '\x1b[42m',
  bgBlue: '\x1b[44m'
};

// Состояние лаунчера
let botProcess = null;
let botStatus = 'stopped'; // stopped | starting | running | error

/**
 * Очистка экрана
 */
function clearScreen() {
  console.clear();
}

/**
 * Вывод заголовка
 */
function printHeader() {
  console.log(colors.cyan + colors.bright);
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║                                                              ║');
  console.log('║   🌾  DIGITAL FARMER BOT — LAUNCHER v1.0                     ║');
  console.log('║                                                              ║');
  console.log('║   Автономный Minecraft-бот с AI и GOAP-планированием         ║');
  console.log('║                                                              ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(colors.reset);
}

/**
 * Вывод статуса бота
 */
function printStatus() {
  const statusColors = {
    stopped: colors.red,
    starting: colors.yellow,
    running: colors.green,
    error: colors.red
  };
  const statusIcons = {
    stopped: '⏹️ ',
    starting: '⏳',
    running: '✅',
    error: '❌'
  };
  const statusText = {
    stopped: 'Остановлен',
    starting: 'Запуск...',
    running: 'Работает',
    error: 'Ошибка'
  };

  console.log(`\n${colors.bright}Статус бота:${colors.reset} ${statusColors[botStatus]}${statusIcons[botStatus]} ${statusText[botStatus]}${colors.reset}`);
  
  if (botStatus === 'running' && botProcess) {
    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);
    console.log(`${colors.dim}Uptime: ${hours}h ${minutes}m ${seconds}s | PID: ${botProcess.pid}${colors.reset}`);
  }
  console.log('');
}

/**
 * Загрузка текущей конфигурации
 * @returns {Object}
 */
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch (err) {
    console.error(colors.red + 'Ошибка загрузки конфигурации:' + colors.reset, err.message);
  }
  return {};
}

/**
 * Сохранение конфигурации
 * @param {Object} config
 */
function saveConfig(config) {
  try {
    const dir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
    console.log(colors.green + '✅ Конфигурация сохранена' + colors.reset);
  } catch (err) {
    console.error(colors.red + 'Ошибка сохранения:' + colors.reset, err.message);
  }
}

/**
 * Загрузка .env файла
 * @returns {Object}
 */
function loadEnv() {
  const env = {};
  try {
    if (fs.existsSync(ENV_PATH)) {
      const content = fs.readFileSync(ENV_PATH, 'utf8');
      for (const line of content.split('\n')) {
        const [key, ...valueParts] = line.split('=');
        if (key && valueParts.length > 0) {
          env[key.trim()] = valueParts.join('=').trim();
        }
      }
    }
  } catch (err) {
    // Игнорируем
  }
  return env;
}

/**
 * Сохранение .env файла
 * @param {Object} env
 */
function saveEnv(env) {
  try {
    const content = Object.entries(env)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
    fs.writeFileSync(ENV_PATH, content);
    console.log(colors.green + '✅ Переменные окружения сохранены' + colors.reset);
  } catch (err) {
    console.error(colors.red + 'Ошибка сохранения .env:' + colors.reset, err.message);
  }
}

/**
 * Вывод текущей конфигурации
 */
function printConfig() {
  const config = loadConfig();
  const env = loadEnv();
  
  console.log(colors.bright + '📋 Текущая конфигурация:' + colors.reset);
  console.log('─'.repeat(50));
  
  // Bot settings
  console.log(colors.cyan + '\n🤖 Бот:' + colors.reset);
  console.log(`   Username: ${config.bot?.username || 'DigitalFarmer'}`);
  console.log(`   Server:   ${config.bot?.host || 'localhost'}:${config.bot?.port || 25565}`);
  console.log(`   Version:  ${config.bot?.version || 'auto'}`);
  console.log(`   Auth:     ${config.bot?.auth || 'offline'}`);
  
  // Security
  console.log(colors.cyan + '\n🔐 Безопасность:' + colors.reset);
  console.log(`   Master:   ${env.BOT_MASTER_USER || '(не задан)'}`);
  console.log(`   Password: ${env.BOT_PASSWORD ? '********' : '(не задан)'}`);
  
  // Features
  console.log(colors.cyan + '\n⚙️ Функции:' + colors.reset);
  console.log(`   Farming:  ${config.farming?.enabled !== false ? '✅' : '❌'}`);
  console.log(`   Combat:   ${config.combat?.enabled !== false ? '✅' : '❌'}`);
  console.log(`   Survival: ${config.survival ? '✅' : '❌'}`);
  
  // LLM
  console.log(colors.cyan + '\n🧠 LLM:' + colors.reset);
  console.log(`   Provider: ${config.llm?.provider || 'lmstudio'}`);
  console.log(`   URL:      ${env.LM_STUDIO_URL || 'http://localhost:1234'}`);
  
  console.log('');
}

/**
 * Интерактивный ввод
 * @param {string} prompt
 * @param {string} [defaultValue]
 * @returns {Promise<string>}
 */
function ask(rl, prompt, defaultValue = '') {
  return new Promise(resolve => {
    const defaultText = defaultValue ? ` [${defaultValue}]` : '';
    rl.question(`${colors.yellow}${prompt}${defaultText}:${colors.reset} `, answer => {
      resolve(answer.trim() || defaultValue);
    });
  });
}

/**
 * Меню настройки
 */
async function settingsMenu(rl) {
  clearScreen();
  printHeader();
  
  const config = loadConfig();
  const env = loadEnv();
  
  console.log(colors.bright + '⚙️  Настройка бота' + colors.reset);
  console.log('─'.repeat(50));
  console.log('(Нажмите Enter чтобы оставить текущее значение)\n');
  
  // Bot settings
  console.log(colors.cyan + '🤖 Настройки бота:' + colors.reset);
  config.bot = config.bot || {};
  config.bot.username = await ask(rl, 'Username', config.bot.username || 'DigitalFarmer');
  config.bot.host = await ask(rl, 'Server IP', config.bot.host || 'localhost');
  config.bot.port = parseInt(await ask(rl, 'Port', String(config.bot.port || 25565)));
  config.bot.version = await ask(rl, 'Version (false = auto)', String(config.bot.version || 'false'));
  if (config.bot.version === 'false') config.bot.version = false;
  
  // Security
  console.log(colors.cyan + '\n🔐 Безопасность:' + colors.reset);
  env.BOT_MASTER_USER = await ask(rl, 'Master Username (ваш ник)', env.BOT_MASTER_USER || '');
  env.BOT_PASSWORD = await ask(rl, 'Server Password (для /login)', env.BOT_PASSWORD || '');
  
  // Features
  console.log(colors.cyan + '\n⚙️ Функции:' + colors.reset);
  config.farming = config.farming || {};
  config.combat = config.combat || {};
  config.survival = config.survival || {};
  
  const farmingEnabled = await ask(rl, 'Farming enabled (y/n)', config.farming.enabled !== false ? 'y' : 'n');
  config.farming.enabled = farmingEnabled.toLowerCase() === 'y';
  
  const combatEnabled = await ask(rl, 'Combat enabled (y/n)', config.combat.enabled !== false ? 'y' : 'n');
  config.combat.enabled = combatEnabled.toLowerCase() === 'y';
  
  const pvpEnabled = await ask(rl, 'PvP allowed (y/n)', config.combat.allowPvP ? 'y' : 'n');
  config.combat.allowPvP = pvpEnabled.toLowerCase() === 'y';
  
  // LLM
  console.log(colors.cyan + '\n🧠 LLM:' + colors.reset);
  config.llm = config.llm || {};
  config.llm.provider = await ask(rl, 'Provider (lmstudio/openai/ollama)', config.llm.provider || 'lmstudio');
  env.LM_STUDIO_URL = await ask(rl, 'LM Studio URL', env.LM_STUDIO_URL || 'http://localhost:1234/v1/chat/completions');
  
  // Dashboard
  console.log(colors.cyan + '\n📊 Dashboard:' + colors.reset);
  config.dashboard = config.dashboard || {};
  config.dashboard.port = parseInt(await ask(rl, 'Dashboard Port', String(config.dashboard.port || 3001)));
  
  // Сохранение
  saveConfig(config);
  saveEnv(env);
  
  console.log('\n' + colors.green + '✅ Настройки сохранены!' + colors.reset);
  await ask(rl, '\nНажмите Enter для продолжения...');
}

/**
 * Запуск бота
 */
async function startBot() {
  if (botStatus === 'running') {
    console.log(colors.yellow + '⚠️  Бот уже запущен!' + colors.reset);
    return;
  }
  
  botStatus = 'starting';
  clearScreen();
  printHeader();
  printStatus();
  
  console.log(colors.cyan + '🚀 Запуск бота...' + colors.reset);
  console.log('─'.repeat(50));
  
  botProcess = spawn('node', ['src/index.js'], {
    cwd: __dirname,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...process.env }
  });
  
  botProcess.stdout.on('data', data => {
    process.stdout.write(data);
  });
  
  botProcess.stderr.on('data', data => {
    process.stderr.write(colors.red + data + colors.reset);
  });
  
  botProcess.on('spawn', () => {
    botStatus = 'running';
    console.log(colors.green + '\n✅ Бот запущен! PID: ' + botProcess.pid + colors.reset);
  });
  
  botProcess.on('error', err => {
    botStatus = 'error';
    console.error(colors.red + '❌ Ошибка запуска: ' + err.message + colors.reset);
  });
  
  botProcess.on('exit', (code, signal) => {
    botStatus = 'stopped';
    botProcess = null;
    console.log(colors.yellow + `\n⏹️  Бот остановлен (code: ${code}, signal: ${signal})` + colors.reset);
  });
  
  // Ждём немного для проверки запуска
  await new Promise(resolve => setTimeout(resolve, 2000));
}

/**
 * Остановка бота
 */
async function stopBot() {
  if (botStatus !== 'running' || !botProcess) {
    console.log(colors.yellow + '⚠️  Бот не запущен' + colors.reset);
    return;
  }
  
  console.log(colors.yellow + '⏹️  Остановка бота...' + colors.reset);
  
  botProcess.kill('SIGTERM');
  
  // Ждём graceful shutdown
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  if (botProcess) {
    console.log(colors.red + '⚠️  Принудительная остановка...' + colors.reset);
    botProcess.kill('SIGKILL');
  }
  
  botStatus = 'stopped';
  botProcess = null;
  console.log(colors.green + '✅ Бот остановлен' + colors.reset);
}

/**
 * Просмотр логов
 */
function viewLogs() {
  clearScreen();
  printHeader();
  
  const logsDir = path.join(__dirname, 'logs');
  const combinedLog = path.join(logsDir, 'combined.log');
  
  console.log(colors.bright + '📜 Последние логи:' + colors.reset);
  console.log('─'.repeat(50));
  
  if (fs.existsSync(combinedLog)) {
    const content = fs.readFileSync(combinedLog, 'utf8');
    const lines = content.split('\n').filter(l => l.trim()).slice(-30);
    for (const line of lines) {
      if (line.includes('ERROR') || line.includes('FATAL')) {
        console.log(colors.red + line + colors.reset);
      } else if (line.includes('WARN')) {
        console.log(colors.yellow + line + colors.reset);
      } else {
        console.log(colors.dim + line + colors.reset);
      }
    }
  } else {
    console.log(colors.dim + 'Логи пока отсутствуют' + colors.reset);
  }
  
  console.log('');
}

/**
 * Главное меню
 */
async function mainMenu() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  
  while (true) {
    clearScreen();
    printHeader();
    printStatus();
    
    console.log(colors.bright + '📋 Главное меню:' + colors.reset);
    console.log('─'.repeat(50));
    console.log('');
    console.log('  ' + colors.green + '[1]' + colors.reset + ' 🚀 Запустить бота');
    console.log('  ' + colors.red + '[2]' + colors.reset + ' ⏹️  Остановить бота');
    console.log('  ' + colors.cyan + '[3]' + colors.reset + ' ⚙️  Настройки');
    console.log('  ' + colors.blue + '[4]' + colors.reset + ' 📋 Показать конфигурацию');
    console.log('  ' + colors.magenta + '[5]' + colors.reset + ' 📜 Просмотр логов');
    console.log('  ' + colors.yellow + '[6]' + colors.reset + ' 🌐 Открыть Dashboard (http://localhost:3001)');
    console.log('  ' + colors.dim + '[0]' + colors.reset + ' 🚪 Выход');
    console.log('');
    
    const choice = await ask(rl, 'Выберите действие');
    
    switch (choice) {
      case '1':
        await startBot();
        await ask(rl, '\nНажмите Enter для продолжения...');
        break;
      case '2':
        await stopBot();
        await ask(rl, '\nНажмите Enter для продолжения...');
        break;
      case '3':
        await settingsMenu(rl);
        break;
      case '4':
        clearScreen();
        printHeader();
        printConfig();
        await ask(rl, 'Нажмите Enter для продолжения...');
        break;
      case '5':
        viewLogs();
        await ask(rl, 'Нажмите Enter для продолжения...');
        break;
      case '6':
        console.log(colors.cyan + '\n🌐 Откройте в браузере: http://localhost:3001' + colors.reset);
        await ask(rl, 'Нажмите Enter для продолжения...');
        break;
      case '0':
        if (botStatus === 'running') {
          console.log(colors.yellow + '\n⚠️  Остановка бота перед выходом...' + colors.reset);
          await stopBot();
        }
        console.log(colors.green + '\n👋 До свидания!' + colors.reset);
        rl.close();
        process.exit(0);
        break;
      default:
        console.log(colors.red + 'Неверный выбор' + colors.reset);
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}

// Обработка Ctrl+C
process.on('SIGINT', async () => {
  if (botStatus === 'running' && botProcess) {
    console.log(colors.yellow + '\n\n⚠️  Остановка бота...' + colors.reset);
    await stopBot();
  }
  console.log(colors.green + '\n👋 До свидания!' + colors.reset);
  process.exit(0);
});

// Запуск
mainMenu().catch(err => {
  console.error(colors.red + 'Критическая ошибка: ' + err.message + colors.reset);
  process.exit(1);
});
