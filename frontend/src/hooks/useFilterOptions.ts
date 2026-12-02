import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { FilterOptions } from '../../../shared/schemas.ts';
import { api } from '../api/client.ts';

export const useFilterOptions = () =>
  useQuery({ queryKey: ['filters'], queryFn: () => api<FilterOptions>('/filters') });

/** Valor que se actualiza cuando se deja de escribir. */
export function useDebounced(value: string, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return settled;
}
