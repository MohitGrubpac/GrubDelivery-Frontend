import type { GroupCollapseTableGroup } from "@/types/ui";

export interface FilterableEmployee {
  id: string;
  name: string;
  employeeId: string;
  role: string;
  restaurantName?: string;
  restaurantId?: string;
  /** Human-facing restaurant identifier (restaurant client_id). */
  restaurantClientId?: string;
  email?: string;
  phone?: string;
  isAvailable?: boolean;
  connectedBoxesStatus?: boolean;
}

/** True when the employee matches a search term by employee or restaurant details. */
export function employeeMatchesSearch<T extends FilterableEmployee>(
  employee: T,
  searchTerm: string
): boolean {
  const lowered = searchTerm.trim().toLowerCase();
  if (!lowered) return true;

  return [
    employee.name,
    employee.employeeId,
    employee.role,
    employee.restaurantName,
    employee.restaurantId,
    employee.restaurantClientId,
    employee.email,
    employee.phone,
  ].some(
    (value) =>
      typeof value === "string" && value.toLowerCase().includes(lowered)
  );
}

export function filterEmployeesBySearch<T extends FilterableEmployee>(
  employees: T[],
  searchTerm: string
): T[] {
  if (!searchTerm.trim()) {
    return employees;
  }

  return employees.filter((employee) =>
    employeeMatchesSearch(employee, searchTerm)
  );
}

/**
 * Filters grouped employees while preserving the group structure. A group whose
 * name matches the query (e.g. a restaurant group) is kept with all its
 * employees; otherwise only matching employees inside the group are kept.
 */
export function filterEmployeeGroupsBySearch<T extends FilterableEmployee>(
  groups: GroupCollapseTableGroup<T>[],
  searchTerm: string
): GroupCollapseTableGroup<T>[] {
  const lowered = searchTerm.trim().toLowerCase();
  if (!lowered) return groups;

  return groups.reduce<GroupCollapseTableGroup<T>[]>((acc, group) => {
    const groupName = typeof group.name === "string" ? group.name : "";
    const groupMatches = groupName.toLowerCase().includes(lowered);
    const allItems = group.items ?? [];
    const items = groupMatches
      ? allItems
      : filterEmployeesBySearch(allItems, searchTerm);

    if (items.length === 0) return acc;

    acc.push({
      ...group,
      items,
      // Client-side filtering can return fewer rows than the server page size.
      pagination:
        items === allItems
          ? group.pagination
          : {
              currentPage: 1,
              pageSize: Math.max(items.length, 1),
              totalItems: items.length,
              totalPages: 1,
            },
    });

    return acc;
  }, []);
}

export function filterEmployeesByRole<T extends FilterableEmployee>(
  employees: T[],
  selectedRoles: Array<string | number>
): T[] {
  if (selectedRoles.length === 0) {
    return employees;
  }

  return employees.filter((employee) =>
    selectedRoles.includes(employee.role.toLowerCase())
  );
}

export function filterAvailableDrivers<T extends FilterableEmployee>(
  employees: T[]
): T[] {
  return employees.filter((employee) => {
    const isDriver = employee.role.toLowerCase() === "driver";
    if (!isDriver) return false;

    // Prefer explicit availability when the API provides it.
    if (typeof employee.isAvailable === "boolean") {
      return employee.isAvailable;
    }

    // Fallback for active employee list where connected status is provided.
    // Available driver means currently not connected to a box.
    if (typeof employee.connectedBoxesStatus === "boolean") {
      return employee.connectedBoxesStatus === false;
    }

    // If availability is unknown, don't include by default.
    return false;
  });
}

export function groupEmployeesByRestaurant<T extends FilterableEmployee>(
  employees: T[],
  getRestaurantName: (employee: T) => string = (emp) => emp.restaurantName || "Unassigned"
): GroupCollapseTableGroup<T>[] {
  const restaurantMap = new Map<string, T[]>();

  employees.forEach((employee) => {
    const restaurantName = getRestaurantName(employee);
    if (!restaurantMap.has(restaurantName)) {
      restaurantMap.set(restaurantName, []);
    }
    restaurantMap.get(restaurantName)!.push(employee);
  });

  const restaurantGroups: GroupCollapseTableGroup<T>[] = [];

  restaurantMap.forEach((employees, restaurantName) => {
    const emptyMessage = restaurantName === "Unassigned" 
      ? "All employees are assigned to their respective restaurants :)"
      : "No employee assigned to this restaurant";
    
    restaurantGroups.push({
      name: restaurantName,
      items: employees as T[],
      emptyMessage,
    });
  });

  const sorted = restaurantGroups.sort((a, b) => {
    const aName = String(a.name || "");
    const bName = String(b.name || "");
    if (aName === "Unassigned") return 1;
    if (bName === "Unassigned") return -1;
    return aName.localeCompare(bName);
  });

  if (!sorted.some((g) => String(g.name) === "Unassigned")) {
    sorted.push({
      name: "Unassigned",
      items: [],
      emptyMessage: "All employees are assigned to their respective restaurants :)",
    });
  }

  return sorted;
}

