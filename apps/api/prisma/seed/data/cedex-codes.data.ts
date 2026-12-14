/**
 * CEDEX / ISO 9897 Lookup Data — Seed Re-export
 *
 * Canonical source is in src/modules/master-data/data/cedex-codes.data.ts.
 * This re-export allows the seed script to import from the same data.
 */
export {
  CEDEX_COMPONENT_CODES,
  CEDEX_DAMAGE_CODES,
  CEDEX_REPAIR_CODES,
  CEDEX_CODE_SET,
} from '../../../src/modules/master-data/data/cedex-codes.data';

export type {
  CedexCode,
  CedexCodeSet,
} from '../../../src/modules/master-data/data/cedex-codes.data';
