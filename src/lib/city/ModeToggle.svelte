<!-- The sun and moon switch of the city page. It stands on its own: put it wherever the page's menu is. -->
<script lang="ts">
	import { cityMode } from '#lib/city/cityMode.svelte.js';

	const night = $derived(cityMode.current === 'night');
</script>

<button
	type="button"
	class:night
	aria-label="Night in the city"
	aria-pressed={night}
	title={night ? 'Switch to day' : 'Switch to night'}
	onclick={() => cityMode.toggle()}
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<g class="sun">
			<circle cx="12" cy="12" r="4.4" />
			<path
				d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"
			/>
		</g>
		<path class="moon" d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" />
	</svg>
</button>

<style>
	button {
		display: inline-grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: hsl(43, 90%, 68%);
		cursor: pointer;
	}

	button:hover {
		background: rgb(255 255 255 / 0.12);
	}

	button:focus-visible {
		outline: 2px solid hsl(185, 90%, 60%);
		outline-offset: 1px;
	}

	svg {
		width: 1.4rem;
		height: 1.4rem;
		overflow: visible;
	}

	.sun,
	.moon {
		fill: currentColor;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		transform-origin: center;
		transition:
			opacity 0.35s ease,
			transform 0.5s ease;
	}

	.moon,
	.night .sun {
		opacity: 0;
		transform: rotate(-70deg) scale(0.6);
	}

	.night .moon {
		opacity: 1;
		transform: none;
	}

	.night {
		color: hsl(210, 60%, 90%);
	}

	@media (prefers-reduced-motion: reduce) {
		.sun,
		.moon {
			transition: none;
		}
	}
</style>
