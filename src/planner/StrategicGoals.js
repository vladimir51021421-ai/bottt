/**
 * @file StrategicGoals.js
 * @description Стратегические цели "от нуля до дракона" для GoalManager
 */

/**
 * @param {import('./GoalManager.js').GoalManager} goalManager 
 */
export function registerStrategicGoals(goalManager) {
  // ═══════════ ВЫЖИВАНИЕ (постоянные фоновые цели) ═══════════

  goalManager.addGoal({
    id: 'survive_food',
    name: 'Поддерживать сытость',
    priority: 95,
    preconditions: {},
    targetState: { isWellFed: true },
    isAchieved: (wm) => wm.isWellFed === true
  });

  goalManager.addGoal({
    id: 'survive_armor',
    name: 'Носить лучшую броню',
    priority: 85,
    preconditions: {},
    targetState: { hasArmor: true },
    isAchieved: (wm) => wm.hasArmor === true
  });

  goalManager.addGoal({
    id: 'clear_hostiles',
    name: 'Зачистить угрозы поблизости',
    priority: 90,
    preconditions: { hasSword: true },
    targetState: { areaCleared: true },
    isAchieved: (wm) => wm.areaCleared === true
  });

  // ═══════════ ЭТАП 1: ДЕРЕВО И КАМЕНЬ ═══════════

  goalManager.addGoal({
    id: 'get_wood',
    name: 'Добыть дерево',
    priority: 80,
    preconditions: {},
    targetState: { hasLogs: true },
    isAchieved: (wm) => wm.hasLogs === true
  });

  goalManager.addGoal({
    id: 'get_planks',
    name: 'Скрафтить доски',
    priority: 78,
    preconditions: {},
    targetState: { hasPlanks: true },
    isAchieved: (wm) => wm.hasPlanks === true,
    parentId: 'get_wood'
  });

  goalManager.addGoal({
    id: 'get_crafting_table',
    name: 'Скрафтить верстак',
    priority: 77,
    preconditions: {},
    targetState: { hasCraftingTable: true },
    isAchieved: (wm) => wm.hasCraftingTable === true,
    parentId: 'get_planks'
  });

  goalManager.addGoal({
    id: 'get_wooden_pickaxe',
    name: 'Скрафтить деревянную кирку',
    priority: 76,
    preconditions: {},
    targetState: { hasPickaxe: true },
    isAchieved: (wm) => wm.hasPickaxe === true,
    parentId: 'get_crafting_table'
  });

  goalManager.addGoal({
    id: 'get_cobblestone',
    name: 'Добыть камень',
    priority: 74,
    preconditions: {},
    targetState: { hasCobblestone: true },
    isAchieved: (wm) => wm.hasCobblestone === true,
    parentId: 'get_wooden_pickaxe'
  });

  goalManager.addGoal({
    id: 'get_stone_tools',
    name: 'Скрафтить каменные инструменты',
    priority: 72,
    preconditions: {},
    targetState: { hasStonePickaxe: true, hasSword: true },
    isAchieved: (wm) => wm.hasStonePickaxe === true && wm.hasSword === true,
    parentId: 'get_cobblestone'
  });

  // ═══════════ ЭТАП 2: ЖЕЛЕЗО ═══════════

  goalManager.addGoal({
    id: 'get_furnace',
    name: 'Скрафтить печку',
    priority: 68,
    preconditions: {},
    targetState: { hasFurnace: true },
    isAchieved: (wm) => wm.hasFurnace === true,
    parentId: 'get_cobblestone'
  });

  goalManager.addGoal({
    id: 'mine_iron',
    name: 'Добыть железную руду',
    priority: 65,
    preconditions: {},
    targetState: { hasRawIron: true },
    isAchieved: (wm) => wm.hasRawIron === true,
    parentId: 'get_stone_tools'
  });

  goalManager.addGoal({
    id: 'smelt_iron',
    name: 'Переплавить железо',
    priority: 63,
    preconditions: {},
    targetState: { hasIronIngots: true },
    isAchieved: (wm) => wm.hasIronIngots === true,
    parentId: 'mine_iron'
  });

  goalManager.addGoal({
    id: 'get_iron_pickaxe',
    name: 'Скрафтить железную кирку',
    priority: 60,
    preconditions: {},
    targetState: { hasIronPickaxe: true },
    isAchieved: (wm) => wm.hasIronPickaxe === true,
    parentId: 'smelt_iron'
  });

  // ═══════════ ЭТАП 3: АЛМАЗЫ ═══════════

  goalManager.addGoal({
    id: 'mine_diamonds',
    name: 'Добыть алмазы',
    priority: 55,
    preconditions: {},
    targetState: { hasDiamonds: true },
    isAchieved: (wm) => wm.hasDiamonds === true,
    parentId: 'get_iron_pickaxe'
  });
}
