import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

type FilterValue = string | number | null | undefined;

export function positiveIdParam(params: URLSearchParams, key: string) {
  const raw = params.get(key);
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function useUrlFilters() {
  const [params, setSearchParams] = useSearchParams();
  const setFilters = useCallback(
    (values: Record<string, FilterValue>) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(values)) {
            if (value === undefined || value === null || value === "") {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return { params, setFilters };
}
