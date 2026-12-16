import { useCallback, useEffect, useRef, useState } from "react";
import { flattenWrappedGroupRecord } from "@/lib/utils/groupedResponse";
import { matchesRestaurantQuery } from "../utils/searchUtils";
import foodService from "@/services/food";
import type { RestaurantData, RestaurantListParams } from "@/types/domain/restaurants";

interface UseRestaurantSearchReturn {
  results: RestaurantData[];
  isSearching: boolean;
  searchError: string | null;
  reset: () => void;
}

/** Minimum characters required before the restaurant search request fires. */
export const RESTAURANT_SEARCH_MIN_LENGTH = 2;

/** API maximum page size (see restaurant.validators.ts). */
const FALLBACK_PAGE_SIZE = 100;
/** Safety cap on fallback pages (100 x 10 = up to 1000 restaurants scanned). */
const FALLBACK_MAX_PAGES = 10;

function getIdValue(value: string | null | undefined, query: string): boolean {
  return !!value && value.toLowerCase().includes(query.trim().toLowerCase());
}

export function useRestaurantSearch({
  query = "",
  limit = 50,
  status = "all",
}: RestaurantListParams): UseRestaurantSearchReturn {
  const [results, setResults] = useState<RestaurantData[]>([]);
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

  const runSearch = useCallback(async (
    q: string,
    l: number,
    s: RestaurantListParams["status"],
    requestId: number,
  ) => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const params: any = { query: q, limit: l };
      if (s && s !== "all") {
        params.status = s;
      }
      const res = await foodService.getRestaurants(params);
      if (requestId !== requestIdRef.current) return;
      if (!res.success || !res.data) {
        setSearchError(res.error ?? "Search failed");
        setResults([]);
        return;
      }

      const collect = (data: RestaurantData[] | Record<string, unknown> | undefined): RestaurantData[] => {
        if (Array.isArray(data)) return data;
        if (data && typeof data === "object") {
          return flattenWrappedGroupRecord<RestaurantData>(data as Record<string, unknown>);
        }
        return [];
      };

      let list = collect(res.data.restaurants ?? res.data.groups as any);

      // The list endpoint matches names first. If the query looks like a
      // restaurant id (or returned nothing), do one broader lookup so search
      // by internal id / client_id works too.
      const hasIdMatch = list.some((r) => getIdValue(r.id, q) || getIdValue(r.client_id, q));
      const idLike = /\d/.test(q);
      if (list.length === 0 || (idLike && !hasIdMatch)) {
        const all: RestaurantData[] = [];

        // The API caps page size at 100, so page through the results instead of
        // asking for everything in one request.
        for (let page = 1; page <= FALLBACK_MAX_PAGES; page++) {
          const fallbackParams: any = { limit: FALLBACK_PAGE_SIZE, page };
          if (s && s !== "all") {
            fallbackParams.status = s;
          }

          const fallback = await foodService.getRestaurants(fallbackParams);
          if (requestId !== requestIdRef.current) return;
          if (!fallback.success || !fallback.data) break;

          const batch = collect(fallback.data.restaurants ?? fallback.data.groups as any);
          all.push(...batch);

          const lastPage = (fallback.pagination as { last_page?: number } | undefined)?.last_page;
          if (batch.length < FALLBACK_PAGE_SIZE || (lastPage !== undefined && page >= lastPage)) break;
        }

        const matches = all.filter((r) => matchesRestaurantQuery(r, q));
        const knownIds = new Set(list.map((r) => r.id));
        list = [...list, ...matches.filter((r) => !knownIds.has(r.id))];
      }

      setResults(list);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.error("[useRestaurantSearch] search error:", err);
      setSearchError(err instanceof Error ? err.message : "Search failed");
      setResults([]);
    } finally {
      if (requestId === requestIdRef.current) setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    if (query.trim().length < RESTAURANT_SEARCH_MIN_LENGTH) {
      setResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    // Cover the debounce window too, so the dropdown can show "Searching..."
    // instead of briefly reporting "No restaurants found".
    setIsSearching(true);
    setSearchError(null);

    const requestId = ++requestIdRef.current;
    timeoutRef.current = setTimeout(() => {
      void runSearch(query, limit, status, requestId);
    }, 300);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [query, limit, status, runSearch]);

  return { results, isSearching, searchError, reset };
}