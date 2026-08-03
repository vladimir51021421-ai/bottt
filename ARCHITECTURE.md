# Architecture

Digital Farmer - автономный Minecraft бот с продвинутой архитектурой на основе AI/LLM.

## Общая структура

```
┌─────────────────────────────────────────────────────────────────┐
│                        Digital Farmer Bot                        │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────────────┐    │
│  │   LLM Core  │  │ Agent Loop   │  │  SmartTaskPlanner   │    │
│  │  (LM Studio)│◄─┤  (ReAct)     │◄─┤  (UtilityAI + GOAP) │    │
│  └─────────────┘  └──────────────┘  └─────────────────────┘    │
│         │                │                       │              │
│         ▼                ▼                       ▼              │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                   Feature Modules                        │   │
│  ├──────────┬──────────┬──────────┬──────────┬─────────────┤   │
│  │ Farming  │ Combat   │Building  │ Redstone │ Exploration │   │
│  ├──────────┼──────────┼──────────┼──────────┼─────────────┤   │
│  │ Economy  │ Raids    │ Social   │ Security │ Humanity    │   │
│  └──────────┴──────────┴──────────┴──────────┴─────────────┘   │
│         │                │                       │              │
│         ▼                ▼                       ▼              │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    Bot Core Layer                        │   │
│  ├──────────┬──────────┬──────────┬──────────┬─────────────┤   │
│  │ Mineflayer│Navigation│Inventory │ Perception│ Memory     │   │
│  └──────────┴──────────┴──────────┴──────────┴─────────────┘   │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │              External Interfaces                         │   │
│  ├─────────────┬──────────────┬────────────────────────────┤   │
│  │ DashboardV2 │ Notifications │ MultiBot Swarm            │   │
│  └─────────────┴──────────────┴────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Поток данных (Data Flow)

```mermaid
graph TD
    A[LLM Input] --> B[AgentLoop/ReAct]
    B --> C{SmartTaskPlanner}
    C -->|Select Goal| D[UtilityAI Scoring]
    D -->|Best Action| E[GOAP Planner]
    E --> F[Feature Module]
    F --> G[Bot Core Actions]
    G --> H[Minecraft Server]
    H --> I[Perception/Events]
    I --> J[Memory Storage]
    J --> K[World Model]
    K --> C
    L[DashboardV2] <-->|WebSocket| C
    M[NotificationService] <-->|Events| C
```

## Основные модули (126+)

### Ядро (Core)
- `src/index.js` - Точка входа
- `src/bot/BotCore.js` - Обёртка над mineflayer
- `src/agent/AgentLoop.js` - Главный цикл агента
- `src/agent/ReActLoop.js` - ReAct reasoning цикл
- `src/agent/LLMAgent.js` - LLM интеграция
- `src/agent/SmartTaskPlanner.js` - Планировщик задач с CropScanner

### Принятие решений (Decision)
- `src/decision/UtilityAI.js` - Система оценки полезности действий
- `src/decision/BehaviorTree.js` - Деревья поведения
- `src/decision/DecisionEngine.js` - Движок принятия решений

### Функциональные модули (Features)
- `src/farming/*` - Автофермерство (Harvest, Replant, CropRegistry)
- `src/combat/*` - Боевая система (MobFarm, PvP, Protection)
- `src/building/*` - Строительство (SafeHouse, BuildingEngine)
- `src/redstone/RedstoneAutomation.js` - Редстоун схемы
- `src/economy/*` - Торговля с жителями
- `src/raids/*` - Рейды (Ocean Monument, Woodland Mansion)
- `src/social/*` - Социальное взаимодействие
- `src/security/*` - Anti-Detection, GriefProtection, TrapDetector
- `src/humanity/*` - Human-like поведение

### Навигация и восприятие
- `src/navigation/*` - Pathfinder, ElytraFlight, StuckDetector
- `src/perception/*` - Vision, Audio, BlockScanner
- `src/gathering/*` - Добыча ресурсов (Mining, Lumberjack)

### Память и обучение
- `src/memory/*` - SQLite storage, RAG, MemoryManager
- `src/ai/*` - ML модели, Pattern recognition

### Мультибот и координация
- `src/multibot/*` - SwarmCoordinator, BotLoadBalancer, FormationManager

### Интерфейсы
- `src/dashboard/DashboardV2.js` - Web UI с картой и графиками
- `src/notifications/NotificationService.js` - Telegram/Discord уведомления
- `src/voice/*` - Голосовые команды

### Инфраструктура
- `src/config/ConfigHotReloader.js` - Hot-reload конфигурации
- `src/logger/*` - Логирование
- `src/replay/*` - Система записи/воспроизведения

## Ключевые интеграции

### CropScanner → SmartTaskPlanner
```javascript
// SmartTaskPlanner.js строка ~242
const cropScan = this.cropScanner.scan(32);
matureCropsNearby = cropScan.mature?.length || 0;
```

### AutoBuilder → Вода для фермы
```javascript
// AutoBuilder.js строка ~228
const waterCenter = { x: cx, y: cy - 1, z: cz };
// Обязательный блок воды в центре фермы
```

### CaptchaSolver → Vision LLM
```javascript
// CaptchaSolver.js строка ~208
const response = await this.llm.askWithVision(prompt, system, base64Image);
```

## Событийная модель

```
EventBus
├── plan:start, plan:step, plan:complete
├── agent:goal_selected, agent:tick
├── navigation:started, navigation:finished
├── combat:started, combat:finished
├── bot:health_changed
├── farming:crop_mature, farming:harvested
├── security:threat_detected
└── notification:death, attack, error, disconnect
```

## Конфигурация

- `config/settings.json` - Основные настройки
- `.env` - Переменные окружения (секреты)
- Hot-reload через `ConfigHotReloader.js`

## Развёртывание

- Docker: `docker-compose.yml`
- Kubernetes: `deploy/kubernetes/`
- Terraform: `deploy/terraform/`

## Тестирование

- Vitest: `vitest.config.js` (80% coverage threshold)
- Unit тесты: `tests/unit/*.test.js`
- Manual тесты: `tests/manual/`

## Лицензия

MIT License - см. `LICENSE`
