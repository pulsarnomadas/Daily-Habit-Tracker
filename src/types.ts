// Shared type definitions for the plugin (backend side).

export type FrequencyPeriod = 'week' | 'month';

export interface HabitTarget {
	// How many checks are required within the period for it to count as "achieved".
	period: FrequencyPeriod;
	count: number;
}

export interface Habit {
	id: string;
	name: string;
	color?: string;
	order: number;
	createdAt: string; // ISO timestamp
	target: HabitTarget;
}

// Map of ISO date (YYYY-MM-DD) -> true. Only checked days are stored.
export type CheckMap = Record<string, true>;

// State sent to the webview. `checks` is keyed by habit id.
export interface HabitState {
	habits: Habit[];
	checks: Record<string, CheckMap>;
	today: string; // YYYY-MM-DD in local time
	firstDayOfWeek: number; // 0 = Sunday ... 6 = Saturday
	locale: string;
}

export const DEFAULT_TARGET: HabitTarget = { period: 'week', count: 1 };
