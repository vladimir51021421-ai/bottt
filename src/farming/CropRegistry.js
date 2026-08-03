/**
 * @file CropRegistry.js
 * @description Реестр сельскохозяйственных культур и типов их роста
 */

/**
 * @typedef {Object} CropInfo
 * @property {string} cropName
 * @property {string} seedName
 * @property {number} matureAge
 * @property {'age' | 'adjacent' | 'column'} [growthType]
 * @property {string} [stemName]
 */

export class CropRegistry {
  constructor() {
    /** @type {Map<string, CropInfo>} */
    this.crops = new Map([
      ['wheat', { cropName: 'wheat', seedName: 'wheat_seeds', matureAge: 7, growthType: 'age' }],
      ['carrots', { cropName: 'carrots', seedName: 'carrot', matureAge: 7, growthType: 'age' }],
      ['potatoes', { cropName: 'potatoes', seedName: 'potato', matureAge: 7, growthType: 'age' }],
      ['beetroots', { cropName: 'beetroots', seedName: 'beetroot_seeds', matureAge: 3, growthType: 'age' }],
      ['nether_wart', { cropName: 'nether_wart', seedName: 'nether_wart', matureAge: 3, growthType: 'age' }],

      // Adjacent growth (pumpkin/melon grow next to stem)
      ['pumpkin', { cropName: 'pumpkin', seedName: 'pumpkin_seeds', matureAge: 0, growthType: 'adjacent', stemName: 'pumpkin_stem' }],
      ['melon', { cropName: 'melon', seedName: 'melon_seeds', matureAge: 0, growthType: 'adjacent', stemName: 'melon_stem' }],

      // Column growth (grow vertically, chop top blocks leaving base)
      ['sugar_cane', { cropName: 'sugar_cane', seedName: 'sugar_cane', matureAge: 0, growthType: 'column' }],
      ['bamboo', { cropName: 'bamboo', seedName: 'bamboo', matureAge: 0, growthType: 'column' }],
      ['cactus', { cropName: 'cactus', seedName: 'cactus', matureAge: 0, growthType: 'column' }]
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
