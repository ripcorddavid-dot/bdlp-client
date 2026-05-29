export function isAsyncRequest(value: unknown): boolean {
	return value === true || value === "1" || value === 1;
}

export function scheduleBackgroundRun<T>(run: () => Promise<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		setTimeout(() => {
			run().then(resolve, reject);
		}, 0);
	});
}

export function trackBackgroundRun<T>(
	store: Map<string, Promise<T>>,
	key: string,
	run: () => Promise<T>,
): Promise<T> {
	const existing = store.get(key);
	if (existing) return existing;

	const tracked = scheduleBackgroundRun(run)
		.catch(() => undefined as unknown as T)
		.finally(() => {
			store.delete(key);
		}) as Promise<T>;

	store.set(key, tracked);
	return tracked;
}

export function trackSingletonRun<T>(
	current: Promise<T> | null,
	run: () => Promise<T>,
	onClear: () => void,
): { promise: Promise<T>; started: boolean } {
	if (current) {
		return { promise: current, started: false };
	}

	const promise = scheduleBackgroundRun(run)
		.catch(() => undefined as unknown as T)
		.finally(onClear) as Promise<T>;

	return { promise, started: true };
}
