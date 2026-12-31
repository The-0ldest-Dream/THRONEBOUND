import type { TasksIntent } from './TasksPage';

export type PageId = 'home' | 'countdowns' | 'tasks' | 'routines' | 'journey' | 'widget' | 'workshop' | 'settings';

/** Switch page, optionally telling the Tasks page what to do on arrival (open the form, show a filter, open a task). */
export type Go = (page: PageId, intent?: TasksIntent) => void;
