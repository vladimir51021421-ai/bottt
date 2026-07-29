/**
 * @file TaskQueue.js
 * @description Очередь задач с приоритетом для выполнения агентом
 */

/**
 * @typedef {Object} Task
 * @property {string} id
 * @property {string} type
 * @property {number} priority
 * @property {Record<string, any>} [data]
 */

export class TaskQueue {
  constructor() {
    /** @type {Task[]} */
    this.tasks = [];
  }

  /**
   * Добавляет задачу с сортировкой по приоритету (наивысший приоритет первым)
   * @param {Task} task 
   */
  enqueue(task) {
    this.tasks.push(task);
    this.tasks.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Извлекает верхнюю задачу
   * @returns {Task | undefined}
   */
  dequeue() {
    return this.tasks.shift();
  }

  /**
   * Просматривает верхнюю задачу
   * @returns {Task | undefined}
   */
  peek() {
    return this.tasks[0];
  }

  /**
   * Очищает очередь
   */
  clear() {
    this.tasks = [];
  }

  /**
   * @returns {number}
   */
  size() {
    return this.tasks.length;
  }
}
