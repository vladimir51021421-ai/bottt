/**
 * @file OreRegistry.js
 * @description Оптимальные Y-высоты для добычи различных видов руды в Minecraft 1.18+
 */

export const ORE_REGISTRY = Object.freeze({
  diamond_ore: { optimalY: -58, minY: -64, maxY: 16, priority: 100 },
  deepslate_diamond_ore: { optimalY: -58, minY: -64, maxY: 16, priority: 100 },
  ancient_debris: { optimalY: 15, minY: 8, maxY: 22, priority: 120, dimension: 'nether' },
  iron_ore: { optimalY: 16, minY: -64, maxY: 320, priority: 80 },
  deepslate_iron_ore: { optimalY: 16, minY: -64, maxY: 72, priority: 80 },
  gold_ore: { optimalY: -16, minY: -64, maxY: 32, priority: 75 },
  deepslate_gold_ore: { optimalY: -16, minY: -64, maxY: 32, priority: 75 },
  coal_ore: { optimalY: 96, minY: 0, maxY: 256, priority: 60 },
  deepslate_coal_ore: { optimalY: 0, minY: -64, maxY: 0, priority: 60 },
  redstone_ore: { optimalY: -58, minY: -64, maxY: 16, priority: 70 },
  deepslate_redstone_ore: { optimalY: -58, minY: -64, maxY: 16, priority: 70 },
  lapis_ore: { optimalY: 0, minY: -64, maxY: 64, priority: 65 },
  deepslate_lapis_ore: { optimalY: 0, minY: -64, maxY: 64, priority: 65 }
});

/**
 * Определение оптимальной высоты для ресурса
 * @param {string} oreType 
 */
export function getOptimalY(oreType) {
  const registry = /** @type {Record<string, any>} */ (ORE_REGISTRY);
  const stats = registry[oreType] || registry[`${oreType}_ore`];
  return stats ? stats.optimalY : 16;
}

