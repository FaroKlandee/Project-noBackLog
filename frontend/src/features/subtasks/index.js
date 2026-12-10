/**
 * @fileoverview Public barrel file for the subtasks feature module.
 *
 * Exported surface:
 *   getSubtasksByCard, createSubtask,
 *   updateSubtask, deleteSubtask — raw async HTTP functions (subtaskService.js)
 *   useCardSubtasks  — hook: one card's checklist with add/toggle/rename/remove
 *   SubtaskSection   — component: the "Subtasks" section of the card dialog
 *   SubtaskProgress  — component: "2/5", a rectangle per subtask (filled when done) and the percentage, shown
 *                      on the board's cards and in the section
 *   percentDone      — util: whole percent done for a done/total pair
 *
 * @module features/subtasks
 */

export * from './api/subtaskService';
export * from './hooks/useCardSubtasks';
export { default as SubtaskProgress, percentDone } from './components/SubtaskProgress';
export { default as SubtaskSection } from './components/SubtaskSection';
