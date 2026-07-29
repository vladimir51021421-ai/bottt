// @ts-nocheck
/**
 * @file spike-farm.js
 * @description Этап -1. Спайк: вертикальный срез Mineflayer API
 * Сбор и пересадка пшеницы, проверка взаимодействия с сундуком.
 */

import mineflayer from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
import Vec3 from 'vec3';

const { pathfinder, Movements, goals } = pathfinderPkg;
const { GoalNear } = goals;

const CONFIG = {
  host: process.env.BOT_HOST || 'localhost',
  port: parseInt(process.env.BOT_PORT || '25565', 10),
  username: process.env.BOT_USERNAME || 'SpikeFarmer',
  version: process.env.BOT_VERSION || '1.20.4'
};

console.log('[Spike] Connecting to server...', CONFIG);

const bot = mineflayer.createBot(CONFIG);

bot.loadPlugin(pathfinder);

bot.once('spawn', async () => {
  console.log('[Spike] Bot spawned successfully at', bot.entity.position);
  const defaultMovements = new Movements(bot);
  defaultMovements.canDig = true;
  defaultMovements.allowParkour = false;
  defaultMovements.dontAllowJumping = true;
  bot.pathfinder.setMovements(defaultMovements);

  try {
    await runSpikeLoop();
  } catch (err) {
    console.error('[Spike] Unhandled error during loop:', err);
  }
});

/**
 * Ищет и собирает зрелую пшеницу
 */
async function harvestOneWheat() {
  const wheatBlockId = bot.registry.blocksByName.wheat?.id;
  if (!wheatBlockId) return false;

  const blocks = bot.findBlocks({ matching: wheatBlockId, maxDistance: 32, count: 10 });
  const matureWheat = blocks.map(pos => bot.blockAt(pos)).find(block => block && block.metadata === 7);

  if (!matureWheat) return false;

  await bot.pathfinder.goto(new GoalNear(matureWheat.position.x, matureWheat.position.y, matureWheat.position.z, 1));
  await bot.dig(matureWheat);

  const seeds = bot.inventory.items().find(i => i.name === 'wheat_seeds');
  if (seeds) {
    await bot.equip(seeds, 'hand');
    const farmland = bot.blockAt(matureWheat.position.offset(0, -1, 0));
    if (farmland && farmland.name === 'farmland') {
      await bot.placeBlock(farmland, new Vec3(0, 1, 0));
    }
  }
  return true;
}

/**
 * Кладёт собранный урожай в ближайший сундук
 */
async function depositHarvest() {
  const chestBlock = bot.findBlock({
    matching: bot.registry.blocksByName.chest?.id,
    maxDistance: 16
  });

  if (!chestBlock) return;

  await bot.pathfinder.goto(new GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 1));
  const chestWindow = await bot.openChest(chestBlock);
  
  const harvestedWheat = bot.inventory.items().find(i => i.name === 'wheat');
  if (harvestedWheat) {
    await chestWindow.deposit(harvestedWheat.type, null, harvestedWheat.count);
  }
  
  chestWindow.close();
}

/**
 * Основной цикл проверки гипотез API
 */
async function runSpikeLoop() {
  for (let cycles = 0; cycles < 10; cycles++) {
    console.log(`\n--- Cycle ${cycles + 1}/10 ---`);
    const harvested = await harvestOneWheat();
    if (harvested) {
      await depositHarvest();
    } else {
      console.log('[Spike] No mature wheat found. Waiting...');
      await sleep(2000);
    }
  }
  console.log('[Spike] Spike loop completed successfully!');
  bot.quit();
}

/**
 * Пауза
 * @param {number} ms 
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

bot.on('error', err => console.error('[Spike] Bot error:', err));
bot.on('kicked', reason => console.log('[Spike] Bot kicked:', reason));

