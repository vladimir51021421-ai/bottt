/**
 * @file constants.js
 * @description Централизованные константы приложения
 */

export const MINECRAFT_VERSION = '1.20.4';

export const EVENTS = Object.freeze({
  APP_START: 'application.start',
  APP_READY: 'application.ready',
  APP_SHUTDOWN: 'application.shutdown',
  APP_ERROR: 'application.error',

  BOT_SPAWN: 'bot.spawn',
  BOT_LOGIN: 'bot.login',
  BOT_DISCONNECT: 'bot.disconnect',
  BOT_KICKED: 'bot.kicked',
  BOT_DEATH: 'bot.death',
  BOT_RESPAWN: 'bot.respawn',

  INVENTORY_CHANGED: 'inventory.changed',
  INVENTORY_FULL: 'inventory.full',
  INVENTORY_EMPTY: 'inventory.empty',

  TOOL_BROKEN: 'tool.broken',
  TOOL_CHANGED: 'tool.changed',

  NAVIGATION_STARTED: 'navigation.started',
  NAVIGATION_FINISHED: 'navigation.finished',
  NAVIGATION_FAIL: 'navigation.fail',

  COMBAT_STARTED: 'combat.started',
  COMBAT_FINISHED: 'combat.finished',
  COMBAT_DAMAGE: 'combat.damage',

  PLANNER_TASK_CREATED: 'planner.task.created',
  PLANNER_TASK_FINISHED: 'planner.task.finished',

  FSM_CHANGED: 'fsm.changed',
  MEMORY_SAVED: 'memory.saved',
  MEMORY_LOADED: 'memory.loaded',

  CONFIG_LOADED: 'config.loaded',
  CONFIG_CHANGED: 'config.changed',

  DANGER_DETECTED: 'danger.detected'
});

export const TIMEOUTS = Object.freeze({
  ACTUATOR_DEFAULT_MS: 15000,
  NAVIGATION_TIMEOUT_MS: 30000,
  CHEST_ACTION_TIMEOUT_MS: 10000,
  HEALTH_MONITOR_CHECK_INTERVAL_MS: 5000,
  HEALTH_MONITOR_MAX_INACTIVITY_MS: 30000
});

export const CROP_CONFIG = Object.freeze({
  SEARCH_RADIUS: 32,
  MAX_CROPS_PER_BATCH: 20
});
