/** Shared matching rule for restaurant search: name, internal id or display id. */
export function matchesRestaurantQuery(
  restaurant: {
    name?: string | null;
    id?: string | null;
    client_id?: string | null;
    manager?: unknown;
  },
  query: string,
): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;

  return [restaurant.name, restaurant.id, restaurant.client_id, restaurant.manager]
    .filter((value): value is string => typeof value === "string")
    .some((value) => value.toLowerCase().includes(normalizedQuery));
}
