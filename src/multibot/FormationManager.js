/**
 * @file FormationManager.js
 * @description Управление строем и групповым передвижением ботов
 */

/**
 * @typedef {Object} MemberPos
 * @property {string} id
 * @property {{ x: number, y: number, z: number }} targetPos
 */

export class FormationManager {
  /**
   * Расчёт позиций строя относительно лидеров/ориентиров
   * @param {string[]} botIds 
   * @param {{ x: number, y: number, z: number }} leaderPos 
   * @param {'line' | 'column' | 'wedge' | 'circle'} formationType 
   * @param {number} [spacing=2] 
   * @returns {MemberPos[]}
   */
  calculatePositions(botIds, leaderPos, formationType, spacing = 2) {
    const results = [];

    for (let i = 0; i < botIds.length; i++) {
      const id = botIds[i];
      let offset = { x: 0, y: 0, z: 0 };

      switch (formationType) {
        case 'line':
          // По шеренге влево/вправо
          offset.x = (i - Math.floor(botIds.length / 2)) * spacing;
          break;
        case 'column':
          // По колонне назад
          offset.z = (i + 1) * spacing;
          break;
        case 'wedge':
          // Клином
          offset.x = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * spacing;
          offset.z = Math.ceil(i / 2) * spacing;
          break;
        case 'circle': {
          // Кругом
          const angle = (i / botIds.length) * 2 * Math.PI;
          offset.x = Math.cos(angle) * spacing * 2;
          offset.z = Math.sin(angle) * spacing * 2;
          break;
        }
      }

      results.push({
        id,
        targetPos: {
          x: Math.round(leaderPos.x + offset.x),
          y: leaderPos.y,
          z: Math.round(leaderPos.z + offset.z)
        }
      });
    }

    return results;
  }
}
