import type { CityHeroMode } from './CityHeroScene.ts';
import { savedMode, saveMode } from './mode.ts';

/** Day or night on the city page: the visitor's own choice once they make one, their device's light or dark until then. */
class CityMode {
	current: CityHeroMode = $state('day');

	/** Read the choice or the device, and keep to the device while there is no choice. Returns how to stop. */
	follow(): () => void {
		const dark = window.matchMedia('(prefers-color-scheme: dark)');
		const read = (): void => {
			this.current = savedMode() ?? (dark.matches ? 'night' : 'day');
		};
		read();
		dark.addEventListener('change', read);
		return () => dark.removeEventListener('change', read);
	}

	toggle(): void {
		this.current = this.current === 'night' ? 'day' : 'night';
		saveMode(this.current);
	}
}

export const cityMode = new CityMode();
