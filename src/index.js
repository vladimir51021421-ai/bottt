/**
 * Digital Farmer - Автономный Minecraft-агент
 * Точка входа приложения
 */

require('dotenv').config();

const Bootstrap = require('./core/Bootstrap');

async function main() {
  console.log('='.repeat(50));
  console.log('DIGITAL FARMER v1.0');
  console.log('='.repeat(50));

  const bootstrap = new Bootstrap();

  try {
    const bot = await bootstrap.createBot();
    await bot.start();
    
    console.log('\nBot is running. Press Ctrl+C to stop.');
    
  } catch (error) {
    console.error('Failed to start Digital Farmer:', error.message);
    process.exit(1);
  }
}

// Запуск
main();
