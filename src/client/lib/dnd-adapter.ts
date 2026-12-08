/**
 * Single isolated adapter around @dnd-kit/react@0.5.3.
 * Centralizes drag/drop primitives so any future 0.x API adjustments happen in one file.
 */
export {
  DragDropProvider,
  DragOverlay,
  useDraggable,
  useDroppable
} from '@dnd-kit/react';

export interface DragPayload {
  kind: 'calendar-event' | 'task-item' | 'task-reorder';
  id: string;
  durationMin?: number;
  sourceDateVn?: string;
}

export interface DropTargetData {
  kind: 'time-slot' | 'day-cell' | 'task-slot';
  dateVn?: string;
  startMin?: number;
  taskId?: string;
}
