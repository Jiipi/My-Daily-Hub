/**
 * Single isolated adapter around @dnd-kit/react@0.5.3.
 * Centralizes drag/drop primitives so any future 0.x API adjustments happen in one file.
 */
import {
  Accessibility,
  AutoScroller,
  Cursor,
  Feedback,
  PreventSelection
} from '@dnd-kit/dom';

export {
  DragDropProvider,
  DragOverlay,
  useDraggable,
  useDroppable
} from '@dnd-kit/react';
export { useSortable } from '@dnd-kit/react/sortable';

/**
 * Restrained auto-scroll preset for Calendar drag-and-drop:
 * Default AutoScroller uses a 20% container threshold + acceleration 25, which causes
 * drops aimed at afternoon slots (e.g. 16:00) to runaway-scroll down to 23:00.
 * Constraining threshold to the extreme 3% viewport edge with gentle acceleration 4 prevents runaway scroll.
 */
export const CALENDAR_DND_PLUGINS = [
  Accessibility,
  AutoScroller.configure({
    threshold: { x: 0.03, y: 0.03 },
    acceleration: 4
  }),
  Cursor,
  Feedback,
  PreventSelection
];

export interface DragPayload {
  kind: 'calendar-event' | 'task-item' | 'task-reorder';
  id: string;
  durationMin?: number;
  sourceDateVn?: string;
  title?: string;
  [key: string]: unknown;
}

export interface DropTargetData {
  kind: 'time-slot' | 'day-cell' | 'task-slot';
  dateVn?: string;
  startMin?: number;
  taskId?: string;
  [key: string]: unknown;
}
