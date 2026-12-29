import type { CityHeroMode } from './CityHeroScene.ts';

const MODE_KEY = 'city-mode';

/** The visitor's own choice, or null if they haven't made one. */
export function savedMode(): CityHeroMode | null {
	try {
		const value = localStorage.getItem(MODE_KEY);
		return value === 'night' || value === 'day' ? value : null;
	} catch {
		return null;
	}
}

export function readMode(): CityHeroMode {
	return savedMode() ?? 'day';
}

export function saveMode(value: CityHeroMode): void {
	try {
		localStorage.setItem(MODE_KEY, value);
	} catch {
		// No storage: the choice lasts for this visit.
	}
}
