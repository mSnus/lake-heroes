import { Cell, hexDistance, neighborOffsetsFor } from './hex';
import { UnitKind } from './types';

export type Placed = Cell & { kind: UnitKind };

/** A lone monster with its own combat rules (see resolveCombat in engine.ts). */
export const isBoss = (kind: UnitKind): boolean => kind === 'dragonBoss';

/** Kinds that cover their own cell plus the six around it. */
export const isLarge = (kind: UnitKind): boolean => kind === 'dragonBoss';

export const cellKey = (c: Cell): string => `${c.col},${c.row}`;

/** Every cell a unit of `kind` covers when its centre stands on `at`. */
export function cellsAt(kind: UnitKind, at: Cell): Cell[] {
  const center = { col: at.col, row: at.row };
  if (!isLarge(kind)) return [center];
  return [center, ...neighborOffsetsFor(at.row).map((o) => ({ col: at.col + o.col, row: at.row + o.row }))];
}

export const unitCells = (u: Placed): Cell[] => cellsAt(u.kind, u);

/** Steps between the two units' nearest cells: 1 = in contact, 0 = overlapping. */
export function unitDistance(a: Placed, b: Placed): number {
  if (!isLarge(a.kind) && !isLarge(b.kind)) return hexDistance(a, b);
  let best = Infinity;
  for (const ca of unitCells(a)) {
    for (const cb of unitCells(b)) best = Math.min(best, hexDistance(ca, cb));
  }

  return best;
}

/** Whether a unit of `kind` can stand centred on `at`: on the board, clear of `blocked`. */
export function fits(kind: UnitKind, at: Cell, cols: number, rows: number, blocked: Set<string>): boolean {
  const free = (c: Cell) => c.col >= 0 && c.col < cols && c.row >= 0 && c.row < rows && !blocked.has(cellKey(c));
  return isLarge(kind) ? cellsAt(kind, at).every(free) : free(at);
}
