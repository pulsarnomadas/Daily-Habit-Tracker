// Data access layer. All habit data lives in *note-level metadata* (Joplin's
// userData API) attached to one dedicated "Daily Habits" note. userData is
// key/value JSON that syncs across devices with per-key timestamp merging.

import joplin from 'api';
import { ModelType } from 'api/types';
import { CheckMap, Habit } from './types';

const ANCHOR_SETTING = 'anchorNoteId';
const ANCHOR_NOTEBOOK = 'Daily Habits';
const ANCHOR_NOTE_TITLE = 'Daily Habits';

const HABITS_KEY = 'habits';
const checksKey = (habitId: string) => `checks.${habitId}`;

const ANCHOR_NOTE_BODY = [
	'# Daily Habits',
	'',
	'This note is the data store for the **Daily Habits** plugin. Your habits and',
	'their daily checks are saved in this note\'s metadata (userData) and sync with',
	'your other devices. You can move or rename this note, but deleting it will',
	'reset your tracker (a new one will be created automatically).',
	'',
].join('\n');

// Returns the id of the dedicated note, creating the notebook + note on first
// run or if the previously stored note has been deleted.
export async function ensureAnchorNote(): Promise<string> {
	const existingId: string = await joplin.settings.value(ANCHOR_SETTING);

	if (existingId) {
		try {
			const note = await joplin.data.get(['notes', existingId], { fields: ['id', 'deleted_time'] });
			// note exists and is not in the trash
			if (note && !note.deleted_time) return existingId;
		} catch (_error) {
			// Not found - fall through and recreate.
		}
	}

	const folder = await joplin.data.post(['folders'], null, { title: ANCHOR_NOTEBOOK });
	const note = await joplin.data.post(['notes'], null, {
		title: ANCHOR_NOTE_TITLE,
		parent_id: folder.id,
		body: ANCHOR_NOTE_BODY,
	});

	await joplin.settings.setValue(ANCHOR_SETTING, note.id);
	return note.id;
}

export async function getHabits(noteId: string): Promise<Habit[]> {
	try {
		const habits = await joplin.data.userDataGet<Habit[]>(ModelType.Note, noteId, HABITS_KEY);
		return Array.isArray(habits) ? habits : [];
	} catch (_error) {
		return [];
	}
}

export async function setHabits(noteId: string, habits: Habit[]): Promise<void> {
	await joplin.data.userDataSet<Habit[]>(ModelType.Note, noteId, HABITS_KEY, habits);
}

export async function getChecks(noteId: string, habitId: string): Promise<CheckMap> {
	try {
		const checks = await joplin.data.userDataGet<CheckMap>(ModelType.Note, noteId, checksKey(habitId));
		return checks && typeof checks === 'object' ? checks : {};
	} catch (_error) {
		return {};
	}
}

export async function setChecks(noteId: string, habitId: string, checks: CheckMap): Promise<void> {
	await joplin.data.userDataSet<CheckMap>(ModelType.Note, noteId, checksKey(habitId), checks);
}

export async function deleteChecks(noteId: string, habitId: string): Promise<void> {
	try {
		await joplin.data.userDataDelete(ModelType.Note, noteId, checksKey(habitId));
	} catch (_error) {
		// Nothing stored yet - ignore.
	}
}

// Collects every habit's check map into a single object keyed by habit id.
export async function getAllChecks(noteId: string, habits: Habit[]): Promise<Record<string, CheckMap>> {
	const result: Record<string, CheckMap> = {};
	for (const habit of habits) {
		result[habit.id] = await getChecks(noteId, habit.id);
	}
	return result;
}

export const settingKeys = { anchor: ANCHOR_SETTING };
