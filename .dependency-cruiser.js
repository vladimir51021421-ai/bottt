/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: {
        circular: true
      }
    },
    {
      name: 'combat-to-memory',
      severity: 'error',
      from: { path: '^src/combat' },
      to: { path: '^src/memory' }
    },
    {
      name: 'inventory-to-navigation',
      severity: 'error',
      from: { path: '^src/inventory' },
      to: { path: '^src/navigation' }
    },
    {
      name: 'farming-to-combat',
      severity: 'error',
      from: { path: '^src/farming' },
      to: { path: '^src/combat' }
    },
    {
      name: 'logger-to-mineflayer',
      severity: 'error',
      from: { path: '^src/logger' },
      to: { path: 'mineflayer' }
    }
  ],
  options: {
    doNotFollow: {
      path: 'node_modules'
    },
    moduleSystems: ['es6']
  }
};
