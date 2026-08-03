/**
 * @file SkillFactory.js
 * @description Фабрика реальных Skill-обёрток для всех движков агента
 * Каждый Skill имеет: preconditions, effects, cost, canExecute, execute
 */

import { SkillAdapter } from './SkillAdapter.js';

/**
 * @param {{ 
 *   combatEngine?: any, lumberjackEngine?: any, miningEngine?: any,
 *   husbandryEngine?: any, craftingEngine?: any, farmingService?: any,
 *   explorationEngine?: any, buildingEngine?: any, bot?: any,
 *   armorManager?: any, survivalManager?: any
 * }} engines 
 * @param {import('./SkillRegistry.js').SkillRegistry} registry 
 */
export function registerAllSkills(engines, registry) {
  const { bot } = engines;

  // ─── СБОР ДЕРЕВА ────────────────────────────────────────
  if (engines.lumberjackEngine) {
    registry.register(SkillAdapter.createSkill({
      name: 'chop_tree',
      preconditions: {},
      effects: { hasLogs: true },
      getCost: () => 3,
      canExecute: () => !!bot,
      execute: async () => {
        const logBlock = bot.findBlock({
          matching: (/** @type {any} */ b) => b.name.includes('_log'),
          maxDistance: 32
        });
        if (!logBlock) throw new Error('No trees nearby');
        await engines.lumberjackEngine.chopTree(logBlock);
      }
    }));
  }

  // ─── КРАФТ ДОСОК ────────────────────────────────────────
  if (engines.craftingEngine) {
    registry.register(SkillAdapter.createSkill({
      name: 'craft_planks',
      preconditions: { hasLogs: true },
      effects: { hasPlanks: true },
      getCost: () => 1,
      canExecute: (wm) => {
        if (!bot) return false;
        return bot.inventory.items().some((/** @type {any} */ i) => i.name.includes('_log'));
      },
      execute: async () => {
        await engines.craftingEngine.craftWithTable('oak_planks', 4);
      }
    }));

    // ─── КРАФТ ПАЛОК ────────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_sticks',
      preconditions: { hasPlanks: true },
      effects: { hasSticks: true },
      getCost: () => 1,
      canExecute: () => !!bot && bot.inventory.items().some((/** @type {any} */ i) => i.name.includes('planks')),
      execute: async () => {
        await engines.craftingEngine.craftWithTable('stick', 4);
      }
    }));

    // ─── КРАФТ ДЕРЕВЯННОЙ КИРКИ ─────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_wooden_pickaxe',
      preconditions: { hasPlanks: true, hasSticks: true },
      effects: { hasPickaxe: true },
      getCost: () => 2,
      canExecute: () => !!bot,
      execute: async () => {
        await engines.craftingEngine.craftWithTable('wooden_pickaxe', 1);
      }
    }));

    // ─── КРАФТ КАМЕННОЙ КИРКИ ───────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_stone_pickaxe',
      preconditions: { hasCobblestone: true, hasSticks: true },
      effects: { hasStonePickaxe: true },
      getCost: () => 2,
      canExecute: () => !!bot && bot.inventory.items().some((/** @type {any} */ i) => i.name === 'cobblestone'),
      execute: async () => {
        await engines.craftingEngine.craftWithTable('stone_pickaxe', 1);
      }
    }));

    // ─── КРАФТ ЖЕЛЕЗНОЙ КИРКИ ───────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_iron_pickaxe',
      preconditions: { hasIronIngots: true, hasSticks: true },
      effects: { hasIronPickaxe: true },
      getCost: () => 3,
      canExecute: () => !!bot && bot.inventory.items().some((/** @type {any} */ i) => i.name === 'iron_ingot'),
      execute: async () => {
        await engines.craftingEngine.craftWithTable('iron_pickaxe', 1);
      }
    }));

    // ─── КРАФТ ВЕРСТАКА ─────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_crafting_table',
      preconditions: { hasPlanks: true },
      effects: { hasCraftingTable: true },
      getCost: () => 1,
      canExecute: () => !!bot,
      execute: async () => {
        await engines.craftingEngine.craftWithTable('crafting_table', 1);
      }
    }));

    // ─── КРАФТ ПЕЧКИ ────────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_furnace',
      preconditions: { hasCobblestone: true },
      effects: { hasFurnace: true },
      getCost: () => 2,
      canExecute: () => !!bot && bot.inventory.count(/** @type {any} */ (bot.registry?.itemsByName?.cobblestone?.id), null) >= 8,
      execute: async () => {
        await engines.craftingEngine.craftWithTable('furnace', 1);
      }
    }));

    // ─── КРАФТ МЕЧА ─────────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'craft_stone_sword',
      preconditions: { hasCobblestone: true, hasSticks: true },
      effects: { hasSword: true },
      getCost: () => 2,
      canExecute: () => !!bot,
      execute: async () => {
        await engines.craftingEngine.craftWithTable('stone_sword', 1);
      }
    }));

    // ─── ПЛАВКА ЖЕЛЕЗА ──────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'smelt_iron',
      preconditions: { hasRawIron: true, hasFurnace: true },
      effects: { hasIronIngots: true },
      getCost: () => 5,
      canExecute: () => !!bot && bot.inventory.items().some((/** @type {any} */ i) => i.name === 'raw_iron'),
      execute: async () => {
        const rawCount = bot.inventory.items()
          .filter((/** @type {any} */ i) => i.name === 'raw_iron')
          .reduce((/** @type {number} */ a, /** @type {any} */ i) => a + i.count, 0);
        await engines.craftingEngine.smeltItem('raw_iron', Math.min(rawCount, 16));
      }
    }));
  }

  // ─── ДОБЫЧА КАМНЯ ───────────────────────────────────────
  if (engines.miningEngine) {
    registry.register(SkillAdapter.createSkill({
      name: 'mine_stone',
      preconditions: { hasPickaxe: true },
      effects: { hasCobblestone: true },
      getCost: () => 3,
      canExecute: () => !!bot,
      execute: async () => {
        const stone = bot.findBlock({
          matching: (/** @type {any} */ b) => b.name === 'stone' || b.name === 'cobblestone',
          maxDistance: 16
        });
        if (!stone) throw new Error('No stone nearby');
        await engines.miningEngine.digVein(stone);
      }
    }));

    // ─── ДОБЫЧА ЖЕЛЕЗНОЙ РУДЫ ───────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'mine_iron',
      preconditions: { hasStonePickaxe: true },
      effects: { hasRawIron: true },
      getCost: () => 6,
      canExecute: () => !!bot,
      execute: async () => {
        const iron = bot.findBlock({
          matching: (/** @type {any} */ b) => b.name === 'iron_ore' || b.name === 'deepslate_iron_ore',
          maxDistance: 64
        });
        if (!iron) throw new Error('No iron ore nearby');
        await engines.miningEngine.digVein(iron);
      }
    }));

    // ─── ДОБЫЧА АЛМАЗОВ ─────────────────────────────────
    registry.register(SkillAdapter.createSkill({
      name: 'mine_diamonds',
      preconditions: { hasIronPickaxe: true },
      effects: { hasDiamonds: true },
      getCost: () => 10,
      canExecute: () => !!bot,
      execute: async () => {
        const diamond = bot.findBlock({
          matching: (/** @type {any} */ b) => b.name === 'diamond_ore' || b.name === 'deepslate_diamond_ore',
          maxDistance: 64
        });
        if (!diamond) throw new Error('No diamond ore nearby');
        await engines.miningEngine.digVein(diamond);
      }
    }));
  }

  // ─── ЭКИПИРОВКА БРОНИ ──────────────────────────────────
  if (engines.armorManager) {
    registry.register(SkillAdapter.createSkill({
      name: 'equip_best_armor',
      preconditions: {},
      effects: { hasArmor: true },
      getCost: () => 1,
      canExecute: () => !!bot && engines.armorManager.hasBetterArmorAvailable(),
      execute: async () => {
        await engines.armorManager.equipBestArmor();
      }
    }));
  }

  // ─── ЕДА ──────────────────────────────────────────────
  if (engines.survivalManager) {
    registry.register(SkillAdapter.createSkill({
      name: 'eat_food',
      preconditions: {},
      effects: { isWellFed: true },
      getCost: () => 1,
      canExecute: () => !!bot && bot.food < 18,
      execute: async () => {
        await engines.survivalManager.checkAndEat();
      }
    }));
  }

  // ─── ФЕРМЕРСТВО ───────────────────────────────────────
  if (engines.farmingService) {
    registry.register(SkillAdapter.createSkill({
      name: 'farm_crops',
      preconditions: {},
      effects: { hasFood: true },
      getCost: () => 4,
      canExecute: () => !!bot,
      execute: async () => {
        await engines.farmingService.harvestAndReplant();
      }
    }));
  }

  // ─── БОЙ ──────────────────────────────────────────────
  if (engines.combatEngine) {
    registry.register(SkillAdapter.createSkill({
      name: 'fight_nearby_hostile',
      preconditions: { hasSword: true },
      effects: { areaCleared: true },
      getCost: () => 5,
      canExecute: () => {
        if (!bot) return false;
        return Object.values(bot.entities).some((/** @type {any} */ e) =>
          e && e.type === 'hostile' && e.position &&
          bot.entity.position.distanceTo(e.position) <= 16
        );
      },
      execute: async () => {
        const hostile = Object.values(bot.entities).find((/** @type {any} */ e) =>
          e && e.type === 'hostile' && e.position &&
          bot.entity.position.distanceTo(e.position) <= 16
        );
        if (hostile) {
          await engines.combatEngine.attack(hostile);
        }
      }
    }));
  }
}
