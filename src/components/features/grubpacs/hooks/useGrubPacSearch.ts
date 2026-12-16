import { useCallback, useEffect, useRef, useState } from "react";
import grubpacService from "@/services/grubpacs";
import type {
	ApiGrubPacSearchResult,
	GrubPacSearchParams,
} from "@/types/domain/grubpacs";

interface UseGrubPacSearchReturn {
	results: ApiGrubPacSearchResult[];
	isSearching: boolean;
	searchError: string | null;
	reset: () => void;
	refetch: () => Promise<void>;
}

/**
 * Client-side guard so the list only ever shows entries that actually match
 * the query. The search endpoint can return the full (unfiltered) result set,
 * which previously made every search look like "all entries".
 */
function matchesGrubPacQuery(
	item: ApiGrubPacSearchResult,
	query: string,
): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return [item.name, item.box_id, item.box_display_id, item.id].some(
		(value) =>
			Boolean(value) && String(value).toLowerCase().includes(needle),
	);
}

export function useGrubPacSearch({
	query,
	limit = 50,
	status,
}: GrubPacSearchParams): UseGrubPacSearchReturn {
	const [results, setResults] = useState<ApiGrubPacSearchResult[]>([]);
	const [isSearching, setIsSearching] = useState(false);
	const [searchError, setSearchError] = useState<string | null>(null);
	const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const requestIdRef = useRef(0);

	const reset = useCallback(() => {
		if (timeoutRef.current) clearTimeout(timeoutRef.current);
		requestIdRef.current += 1;
		setResults([]);
		setIsSearching(false);
		setSearchError(null);
	}, []);

	const runSearch = useCallback(
		async (
			q: string,
			l: number,
			s: GrubPacSearchParams["status"],
			requestId: number,
		) => {
			setIsSearching(true);
			setSearchError(null);

			try {
				const res = await grubpacService.search({
					query: q,
					limit: l,
					status: s,
				});
				if (requestId !== requestIdRef.current) return;

				if (res.success) {
					const payload = res.data as unknown;
					let list: ApiGrubPacSearchResult[] = [];

					if (Array.isArray(payload)) {
						list = payload as ApiGrubPacSearchResult[];
					} else if (payload && typeof payload === "object") {
						const record = payload as {
							boxes?: ApiGrubPacSearchResult[];
							grubpacs?: ApiGrubPacSearchResult[];
							items?: ApiGrubPacSearchResult[];
						};

						if (Array.isArray(record.boxes)) {
							list = record.boxes;
						} else if (Array.isArray(record.grubpacs)) {
							list = record.grubpacs;
						} else if (Array.isArray(record.items)) {
							list = record.items;
						}
					}

					// The endpoint can return an unfiltered set — narrow it to real
					// matches so searching by id/code/name shows only the hit.
					setResults(
						list.filter((item) => matchesGrubPacQuery(item, q)),
					);
				} else {
					setSearchError(res.error ?? "Search failed");
					setResults([]);
				}
			} catch (err) {
				if (requestId !== requestIdRef.current) return;
				console.error("[useGrubPacSearch] search error:", err);
				setSearchError(
					err instanceof Error ? err.message : "Search failed",
				);
				setResults([]);
			} finally {
				if (requestId === requestIdRef.current) setIsSearching(false);
			}
		},
		[],
	);

	const latestRef = useRef({ query, limit, status });
	latestRef.current = { query, limit, status };

	/** Re-runs the current query immediately and resolves when fresh results
	 * are in, so callers can await it after edits or suspends. */
	const refetch = useCallback(async (): Promise<void> => {
		const { query: q, limit: l, status: s } = latestRef.current;
		if (!q.trim()) return;
		if (timeoutRef.current) clearTimeout(timeoutRef.current);
		const requestId = ++requestIdRef.current;
		await runSearch(q, l, s, requestId);
	}, [runSearch]);

	useEffect(() => {
		if (timeoutRef.current) clearTimeout(timeoutRef.current);

		if (!query.trim()) {
			setResults([]);
			setIsSearching(false);
			setSearchError(null);
			return;
		}

		const requestId = ++requestIdRef.current;
		timeoutRef.current = setTimeout(() => {
			void runSearch(query, limit, status, requestId);
		}, 300);

		return () => {
			if (timeoutRef.current) clearTimeout(timeoutRef.current);
		};
	}, [query, limit, status, runSearch]);

	return {
		results,
		isSearching,
		searchError,
		reset,
		refetch,
	};
}