import { useEffect, useState } from "react";
import debounceFn from "debounce-fn";

export function useDebouncedValue<T>(value: T, wait = 300): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const update = debounceFn(setDebouncedValue, { wait });
    update(value);
    return () => update.cancel();
  }, [value, wait]);

  return debouncedValue;
}
