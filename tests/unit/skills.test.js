/**
 * @file tests/unit/skills.test.js
 * @description Тесты для SkillRegistry и SkillAdapter
 */

import { describe, it, expect } from 'vitest';
import { SkillRegistry } from '../../src/skills/SkillRegistry.js';
import { SkillAdapter } from '../../src/skills/SkillAdapter.js';

describe('SkillAdapter', () => {
  it('should create a valid skill object', () => {
    const skill = SkillAdapter.createSkill({
      name: 'test_skill',
      execute: async () => 'done',
      preconditions: { hasWood: true },
      effects: { hasPlanks: true }
    });

    expect(skill.name).toBe('test_skill');
    expect(skill.canExecute({})).toBe(true);
    expect(skill.getCost({})).toBe(1);
    expect(skill.getPreconditions()).toEqual({ hasWood: true });
    expect(skill.getEffects()).toEqual({ hasPlanks: true });
  });
});

describe('SkillRegistry', () => {
  it('should register and retrieve skills', () => {
    const registry = new SkillRegistry();
    const skill = SkillAdapter.createSkill({ name: 'mine_diamond', execute: async () => {} });
    registry.register(skill);
    expect(registry.get('mine_diamond')).toBe(skill);
  });

  it('should filter executable skills', () => {
    const registry = new SkillRegistry();

    registry.register(SkillAdapter.createSkill({
      name: 'skill_a',
      canExecute: () => true,
      execute: async () => {}
    }));

    registry.register(SkillAdapter.createSkill({
      name: 'skill_b',
      canExecute: () => false,
      execute: async () => {}
    }));

    const executable = registry.getExecutableSkills({});
    expect(executable.length).toBe(1);
    expect(executable[0].name).toBe('skill_a');
  });

  it('should return all registered skills', () => {
    const registry = new SkillRegistry();
    registry.register(SkillAdapter.createSkill({ name: 'a', execute: async () => {} }));
    registry.register(SkillAdapter.createSkill({ name: 'b', execute: async () => {} }));
    registry.register(SkillAdapter.createSkill({ name: 'c', execute: async () => {} }));
    expect(registry.getAll().length).toBe(3);
  });
});
