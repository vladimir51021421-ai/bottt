/**
 * @file WeaponRegistry.js
 * @description Таблица приоритетов оружия и боевых характеристик для Minecraft 1.9+
 */

export const WEAPON_REGISTRY = Object.freeze({
  netherite_sword: { type: 'sword', damage: 8, attackSpeed: 1.6, cooldownMs: 625, priority: 100 },
  diamond_sword: { type: 'sword', damage: 7, attackSpeed: 1.6, cooldownMs: 625, priority: 90 },
  iron_sword: { type: 'sword', damage: 6, attackSpeed: 1.6, cooldownMs: 625, priority: 80 },
  stone_sword: { type: 'sword', damage: 5, attackSpeed: 1.6, cooldownMs: 625, priority: 70 },
  wooden_sword: { type: 'sword', damage: 4, attackSpeed: 1.6, cooldownMs: 625, priority: 60 },

  netherite_axe: { type: 'axe', damage: 10, attackSpeed: 1.0, cooldownMs: 1000, priority: 85 },
  diamond_axe: { type: 'axe', damage: 9, attackSpeed: 1.0, cooldownMs: 1000, priority: 75 },
  iron_axe: { type: 'axe', damage: 9, attackSpeed: 0.9, cooldownMs: 1111, priority: 65 },
  stone_axe: { type: 'axe', damage: 9, attackSpeed: 0.8, cooldownMs: 1250, priority: 55 },
  wooden_axe: { type: 'axe', damage: 7, attackSpeed: 0.8, cooldownMs: 1250, priority: 45 },

  trident: { type: 'trident', damage: 9, attackSpeed: 1.1, cooldownMs: 909, priority: 88 },
  bow: { type: 'ranged', damage: 6, attackSpeed: 0.5, cooldownMs: 2000, priority: 70 },
  crossbow: { type: 'ranged', damage: 9, attackSpeed: 0.8, cooldownMs: 1250, priority: 75 }
});

/**
 * Выбор наилучшего оружия из списка имеющихся предметов
 * @param {Array<{ name: string, rawItem: any }>} items 
 * @param {string} [targetCategory='hostile'] 
 */
export function selectBestWeapon(items, targetCategory = 'hostile') {
  const reg = /** @type {Record<string, any>} */ (WEAPON_REGISTRY);
  const weapons = items
    .filter(i => reg[i.name])
    .map(i => ({ ...i, stats: reg[i.name] }))
    .sort((a, b) => b.stats.priority - a.stats.priority);

  return weapons.length > 0 ? weapons[0] : null;
}

