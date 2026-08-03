/**
 * @file FoodRegistry.js
 * @description Таблица пищевой ценности и насыщения (saturation) для продуктов Minecraft
 */

/** @type {Record<string, { food: number, saturation: number, priority: number, special?: boolean }>} */
export const FOOD_REGISTRY = Object.freeze({

  golden_carrot: { food: 6, saturation: 14.4, priority: 100 },
  golden_apple: { food: 4, saturation: 9.6, priority: 95, special: true },
  cooked_beef: { food: 8, saturation: 12.8, priority: 90 },
  cooked_porkchop: { food: 8, saturation: 12.8, priority: 90 },
  cooked_mutton: { food: 6, saturation: 9.6, priority: 80 },
  cooked_salmon: { food: 6, saturation: 9.6, priority: 80 },
  cooked_chicken: { food: 6, saturation: 7.2, priority: 75 },
  cooked_cod: { food: 5, saturation: 6.0, priority: 70 },
  baked_potato: { food: 5, saturation: 6.0, priority: 70 },
  bread: { food: 5, saturation: 6.0, priority: 70 },
  apple: { food: 4, saturation: 2.4, priority: 50 },
  carrot: { food: 3, saturation: 3.6, priority: 45 },
  beetroot: { food: 1, saturation: 1.2, priority: 30 },
  sweet_berries: { food: 2, saturation: 0.4, priority: 25 },
  melon_slice: { food: 2, saturation: 1.2, priority: 25 },
  potato: { food: 1, saturation: 0.6, priority: 20 }
});

/**
 * Получить характеристики продукта
 * @param {string} name 
 */
export function getFoodStats(name) {
  return FOOD_REGISTRY[name] || null;
}

/**
 * Отсортировать список предметов инвентаря по эффективности еды
 * @param {Array<{ name: string, count: number }>} items 
 */
export function sortFoodByEfficiency(items) {
  return items
    .filter(item => FOOD_REGISTRY[item.name])
    .sort((a, b) => {
      const statsA = FOOD_REGISTRY[a.name];
      const statsB = FOOD_REGISTRY[b.name];
      return (statsB.priority || 0) - (statsA.priority || 0);
    });
}

