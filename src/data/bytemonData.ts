import type { BiomeId, ByteMonSpec } from '../types';
import { BYTEMON_PART1 } from './bytemonPart1';
import { BYTEMON_PART2 } from './bytemonPart2';

export const ALL_BYTEMON: ByteMonSpec[] = [...BYTEMON_PART1, ...BYTEMON_PART2];

export const BYTEMON_MAP: Record<string, ByteMonSpec> = Object.fromEntries(
  ALL_BYTEMON.map((b) => [b.id, b]),
);

export function getByteMonById(id: string): ByteMonSpec | undefined {
  return BYTEMON_MAP[id];
}

export function getByteMonByBiome(biome: BiomeId): ByteMonSpec[] {
  if (biome === 'hub') return [];
  return ALL_BYTEMON.filter((b) => b.biome === biome);
}
