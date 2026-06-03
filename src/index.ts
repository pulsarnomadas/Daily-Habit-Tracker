import joplin from 'api';
import { MenuItemLocation, SettingItemType, ToolbarButtonLocation } from 'api/types';
import { CheckMap, Habit, HabitState } from './types';
import {
	deleteChecks,
	ensureAnchorNote,
	getAllChecks,
	getChecks,
	getHabits,
	setChecks,
	setHabits,
	settingKeys,
} from './dataStore';

const SETTINGS_SECTION = 'dailyHabits';

// Local-time YYYY-MM-DD (avoids UTC off-by-one from toISOString()).
function localISODate(date = new Date()): string {
	const y = date.getFullYear();
	const m = `${date.getMonth() + 1}`.padStart(2, '0');
	const d = `${date.getDate()}`.padStart(2, '0');
	return `${y}-${m}-${d}`;
}

// Returns 0 (Sunday) .. 6 (Saturday) for the locale's first day of week,
// falling back to Monday (1) when the runtime can't tell us.
function firstDayOfWeekFor(locale: string): number {
	try {
		const loc: any = new (Intl as any).Locale(locale);
		const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
		if (info && typeof info.firstDay === 'number') {
			// Intl uses 1 (Mon) .. 7 (Sun); JS getDay() uses 0 (Sun) .. 6 (Sat).
			return info.firstDay % 7;
		}
	} catch (_error) {
		// ignore - use fallback
	}
	return 1; // Monday
}

async function resolveLocale(): Promise<string> {
	try {
		const locale = await joplin.settings.globalValue('locale');
		if (locale && typeof locale === 'string') return locale.replace('_', '-');
	} catch (_error) {
		// ignore
	}
	return 'en-US';
}

async function buildState(noteId: string): Promise<HabitState> {
	const habits = await getHabits(noteId);
	habits.sort((a, b) => a.order - b.order);
	const checks = await getAllChecks(noteId, habits);
	const locale = await resolveLocale();
	return {
		habits,
		checks,
		today: localISODate(),
		firstDayOfWeek: firstDayOfWeekFor(locale),
		locale,
	};
}

interface IncomingMessage {
	type: 'getData' | 'addHabit' | 'updateHabit' | 'removeHabit' | 'toggleCheck';
	habit?: Habit;
	id?: string;
	patch?: Partial<Habit>;
	habitId?: string;
	date?: string;
	value?: boolean;
}

async function handleMessage(message: IncomingMessage): Promise<HabitState> {
	const noteId = await ensureAnchorNote();

	switch (message.type) {
	case 'getData':
		break;

	case 'addHabit': {
		if (message.habit) {
			const habits = await getHabits(noteId);
			habits.push(message.habit);
			await setHabits(noteId, habits);
		}
		break;
	}

	case 'updateHabit': {
		if (message.id && message.patch) {
			const habits = await getHabits(noteId);
			const idx = habits.findIndex(h => h.id === message.id);
			if (idx >= 0) {
				habits[idx] = { ...habits[idx], ...message.patch, id: habits[idx].id };
				await setHabits(noteId, habits);
			}
		}
		break;
	}

	case 'removeHabit': {
		if (message.id) {
			const habits = await getHabits(noteId);
			await setHabits(noteId, habits.filter(h => h.id !== message.id));
			await deleteChecks(noteId, message.id);
		}
		break;
	}

	case 'toggleCheck': {
		if (message.habitId && message.date) {
			const checks: CheckMap = await getChecks(noteId, message.habitId);
			if (message.value) checks[message.date] = true;
			else delete checks[message.date];
			await setChecks(noteId, message.habitId, checks);
		}
		break;
	}
	}

	return buildState(noteId);
}

joplin.plugins.register({
	onStart: async function () {
		await joplin.settings.registerSection(SETTINGS_SECTION, {
			label: 'Daily Habits',
			iconName: 'fas fa-check-double',
		});

		await joplin.settings.registerSettings({
			[settingKeys.anchor]: {
				value: '',
				type: SettingItemType.String,
				public: false,
				label: 'Daily Habits data note id',
				section: SETTINGS_SECTION,
			},
		});

		const panel = await joplin.views.panels.create('dailyHabitsPanel');
		await joplin.views.panels.setHtml(panel, '<div id="root">Loading Daily Habits…</div>');
		await joplin.views.panels.addScript(panel, './panel/panel.css');
		await joplin.views.panels.addScript(panel, './panel/panel.js');

		await joplin.views.panels.onMessage(panel, (message: IncomingMessage) => handleMessage(message));

		await joplin.commands.register({
			name: 'dailyHabits.togglePanel',
			label: 'Daily Habits: open tracker',
			iconName: 'fas fa-check-double',
			execute: async () => {
				try {
					const isVisible = await joplin.views.panels.visible(panel);
					if (isVisible) await joplin.views.panels.hide(panel);
					else await joplin.views.panels.show(panel);
				} catch (_error) {
					await joplin.views.panels.show(panel);
				}
			},
		});

		// EditorToolbar works on both desktop and mobile. The Tools menu item is
		// desktop-only - guard both so a platform quirk can't abort onStart and
		// leave the panel unregistered.
		try {
			await joplin.views.toolbarButtons.create(
				'dailyHabitsToggle',
				'dailyHabits.togglePanel',
				ToolbarButtonLocation.EditorToolbar,
			);
		} catch (_error) { /* toolbar button unavailable on this platform */ }

		try {
			await joplin.views.menuItems.create(
				'dailyHabitsMenuItem',
				'dailyHabits.togglePanel',
				MenuItemLocation.Tools,
			);
		} catch (_error) { /* menu item unavailable on this platform */ }

		// Mobile-friendly fallback: open the panel on startup so it is reachable
		// even where the toolbar button is hard to find (and on desktop it just
		// docks the panel in the sidebar). Harmless if show() is a no-op.
		try {
			await joplin.views.panels.show(panel);
		} catch (_error) { /* show() unsupported on this platform */ }
	},
});
