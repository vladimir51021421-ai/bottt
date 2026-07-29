/**
 * @file UtilityAI.js
 * @description Оценка приоритетов конкурирующих действий на основе функции полезности (Utility AI)
 */

/**
 * @typedef {Object} UtilityContext
 * @property {number} health
 * @property {number} food
 * @property {number} matureCropsCount
 * @property {number} dangerLevel
 * @property {boolean} isInventoryFull
 */

export class UtilityAI {
  /**
   * Оценивает приоритеты действий
   * @param {UtilityContext} context 
   * @returns {Array<{ action: string, score: number }>}
   */
  evaluate(context) {
    const scores = [];

    // 1. Отступление / Защита
    const fleeScore = context.dangerLevel * 100;
    scores.push({ action: 'FLEE', score: fleeScore });

    // 2. Питание
    const eatScore = context.food < 10 ? (20 - context.food) * 10 : 0;
    scores.push({ action: 'EAT', score: eatScore });

    // 3. Выгрузка урожая в сундук
    const depositScore = context.isInventoryFull ? 80 : 0;
    scores.push({ action: 'DEPOSIT', score: depositScore });

    // 4. Сбор урожая
    const farmScore = context.matureCropsCount > 0 ? Math.min(context.matureCropsCount * 5, 50) : 0;
    scores.push({ action: 'FARM', score: farmScore });

    // 5. Ожидание
    scores.push({ action: 'IDLE', score: 1 });

    return scores.sort((a, b) => b.score - a.score);
  }
}
