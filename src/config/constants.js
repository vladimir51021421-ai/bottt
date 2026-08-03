/**
 * @file constants.js
 * @description Централизованные константы приложения
 */

export const MINECRAFT_VERSION = '1.20.4';

export const EVENTS = Object.freeze({
  // Application lifecycle
  APP_START: 'application.start',
  APP_READY: 'application.ready',
  APP_SHUTDOWN: 'application.shutdown',
  APP_ERROR: 'application.error',

  // Bot connection
  BOT_SPAWN: 'bot.spawn',
  BOT_LOGIN: 'bot.login',
  BOT_DISCONNECT: 'bot.disconnect',
  BOT_KICKED: 'bot.kicked',
  BOT_DEATH: 'bot.death',
  BOT_RESPAWN: 'bot.respawn',
  BOT_HEALTH_CHANGED: 'bot.health_changed',

  // Inventory
  INVENTORY_CHANGED: 'inventory.changed',
  INVENTORY_FULL: 'inventory.full',
  INVENTORY_EMPTY: 'inventory.empty',

  // Tools
  TOOL_BROKEN: 'tool.broken',
  TOOL_CHANGED: 'tool.changed',

  // Navigation
  NAVIGATION_STARTED: 'navigation.started',
  NAVIGATION_FINISHED: 'navigation.finished',
  NAVIGATION_FAIL: 'navigation.fail',
  NAVIGATION_STUCK: 'navigation.stuck',

  // Combat
  COMBAT_STARTED: 'combat.started',
  COMBAT_FINISHED: 'combat.finished',
  COMBAT_DAMAGE: 'combat.damage',

  // Planner
  PLANNER_TASK_CREATED: 'planner.task.created',
  PLANNER_TASK_FINISHED: 'planner.task.finished',
  PLAN_START: 'plan:start',
  PLAN_STEP: 'plan:step',
  PLAN_COMPLETE: 'plan:complete',

  // Agent
  AGENT_GOAL_SELECTED: 'agent:goal_selected',
  AGENT_TICK: 'agent:tick',

  // FSM
  FSM_CHANGED: 'fsm.changed',

  // Memory
  MEMORY_SAVED: 'memory.saved',
  MEMORY_LOADED: 'memory.loaded',

  // Config
  CONFIG_LOADED: 'config.loaded',
  CONFIG_CHANGED: 'config.changed',

  // Danger & Survival
  DANGER_DETECTED: 'danger.detected',
  REFLEX_INTERRUPT: 'reflex.interrupt',
  SURVIVAL_EAT: 'survival.eat',
  SURVIVAL_SLEEP: 'survival.sleep',

  // Features
  HOME_SET: 'home:set_request',
  HOME_GO: 'home:go_request',
  GUARD_TOGGLE: 'guard:toggle',
  TRADE_TOGGLE: 'trade:toggle',
  SLEEP_REQUEST: 'sleep:request',
  BUILD_REQUEST: 'build:request',
  CRAFT_REQUEST: 'craft:request',
  PVP_TOGGLE: 'pvp:toggle',
  AUTONOMOUS_TOGGLE: 'autonomous:toggle'
});

export const THRESHOLDS = Object.freeze({
  CRITICAL_HEALTH_THRESHOLD: 6,
  LOW_HEALTH_THRESHOLD: 10,
  FOOD_THRESHOLD: 14,
  CRITICAL_FOOD_THRESHOLD: 6,
  MAX_SAFE_FALL_HEIGHT: 3,
  MIN_OXYGEN_LEVEL: 4
});

export const TIMEOUTS = Object.freeze({
  ACTUATOR_DEFAULT_MS: 15000,
  NAVIGATION_TIMEOUT_MS: 30000,
  CHEST_ACTION_TIMEOUT_MS: 10000,
  CONNECTION_TIMEOUT_MS: 30000,
  
  // Health Monitor — увеличены для предотвращения ложных срабатываний
  HEALTH_MONITOR_CHECK_INTERVAL_MS: 10000,
  HEALTH_MONITOR_MAX_INACTIVITY_MS: 120000,
  HEALTH_MONITOR_IDLE_THRESHOLD_MS: 60000,
  
  // Reconnect
  RECONNECT_BASE_DELAY_MS: 5000,
  RECONNECT_MAX_DELAY_MS: 60000,
  RECONNECT_MAX_ATTEMPTS: 10,
  
  // Shutdown
  SHUTDOWN_HANDLER_TIMEOUT_MS: 10000,
  SHUTDOWN_TOTAL_TIMEOUT_MS: 30000
});

export const CROP_CONFIG = Object.freeze({
  SEARCH_RADIUS: 32,
  MAX_CROPS_PER_BATCH: 20,
  REPLANT_DELAY_MS: 500
});

export const SECURITY = Object.freeze({
  COMMAND_COOLDOWN_MS: 3000,
  MAX_COMMANDS_PER_MINUTE: 20,
  CHAT_MESSAGE_MAX_LENGTH: 256,
  RATE_LIMIT_WINDOW_MS: 60000
});

export const LIMITS = Object.freeze({
  MAX_EVENT_LISTENERS: 100,
  MAX_SSE_CLIENTS: 50,
  MAX_CACHED_LOCATIONS: 1000,
  MAX_LOG_ENTRIES: 10000
});
