import { useState } from 'react';
import type { Operation } from '../../../shared/schemas.ts';
import { useFilterOptions } from '../hooks/useFilterOptions.ts';

interface Props {
  value: string;
  onChange: (code: string, operation: Operation | undefined) => void;
  required?: boolean;
}

/** Elige una operación del catálogo: primero la línea y luego la operación. */
export function OperationPicker({ value, onChange, required }: Props) {
  const operations = useFilterOptions().data?.operations ?? [];
  const [line, setLine] = useState('');
  const lines = [...new Set(operations.map((o) => o.line))];

  return (
    <>
      <div className="field">
        <label htmlFor="op-line">Línea</label>
        <select
          id="op-line"
          className="select"
          value={line}
          required={required}
          onChange={(e) => {
            setLine(e.target.value);
            onChange('', undefined);
          }}
        >
          <option value="">Elige…</option>
          {lines.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="op-code">Operación</label>
        <select
          id="op-code"
          className="select"
          value={value}
          required={required}
          disabled={!line}
          onChange={(e) =>
            onChange(
              e.target.value,
              operations.find((o) => o.code === e.target.value),
            )
          }
        >
          <option value="">Elige…</option>
          {operations
            .filter((o) => o.line === line)
            .map((o) => (
              <option key={o.code} value={o.code}>
                {[o.zone, o.name].filter(Boolean).join(' · ')}
              </option>
            ))}
        </select>
      </div>
    </>
  );
}
