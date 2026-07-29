/**
 * @file BehaviorTree.js
 * @description Модульный движок Дерева Поведений (Behavior Tree)
 */

export const BT_STATUS = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE',
  RUNNING: 'RUNNING'
});

export class Node {
  /**
   * @returns {Promise<string>}
   */
  async tick() {
    return BT_STATUS.FAILURE;
  }
}

export class SelectorNode extends Node {
  /**
   * @param {Node[]} children 
   */
  constructor(children = []) {
    super();
    this.children = children;
  }

  async tick() {
    for (const child of this.children) {
      const status = await child.tick();
      if (status !== BT_STATUS.FAILURE) {
        return status;
      }
    }
    return BT_STATUS.FAILURE;
  }
}

export class SequenceNode extends Node {
  /**
   * @param {Node[]} children 
   */
  constructor(children = []) {
    super();
    this.children = children;
  }

  async tick() {
    for (const child of this.children) {
      const status = await child.tick();
      if (status !== BT_STATUS.SUCCESS) {
        return status;
      }
    }
    return BT_STATUS.SUCCESS;
  }
}

export class ActionNode extends Node {
  /**
   * @param {() => Promise<string>} actionFn 
   */
  constructor(actionFn) {
    super();
    this.actionFn = actionFn;
  }

  async tick() {
    return await this.actionFn();
  }
}
