/**
 * @file CropRegistry.js
 * @description Реестр поддерживаемых сельскохозяйственных культур и сопоставление их семян
 */

/**
 * @typedef {Object} CropInfo
 * @property {string} cropName
 * @property {string} seedName
 * @property {number} matureAge
 */

export class CropRegistry {
  constructor() {
    /** @type {Map<string, CropInfo>} */
    this.crops = new Map([
      ['wheat', { cropName: 'wheat', seedName: 'wheat_seeds', matureAge: 7 }],
      ['carrots', { cropName: 'carrots', seedName: 'carrot', matureAge: 7 }],
      ['potatoes', { cropName: 'potatoes', seedName: 'potato', matureAge: 7 }],
      ['beetroots', { cropName: 'beetroots', seedName: 'beetroot_seeds', matureAge: 3 }],
      ['nether_wart', { cropName: 'nether_wart', seedName: 'nether_wart', matureAge: 3 }]
    ]);
  }

  /**
   * Информация о культуре
   * @param {string} cropName 
   * @returns {CropInfo | undefined}
   */
  getCropInfo(cropName) {
    return this.crops.get(cropName);
  }

  /**
   * Название семени для культуры
   * @param {string} cropName 
   * @returns {string | undefined}
   */
  getSeedName(cropName) {
    return this.crops.get(cropName)?.seedName;
  }
}
