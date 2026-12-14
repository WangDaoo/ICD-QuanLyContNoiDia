import { TariffPolicy } from './tariff.policy';
import { ContainerSize, ContainerType, TariffDirection, TariffRule } from '../../../generated/prisma/client';

describe('tariff rule resolution', () => {
  const policy = new TariffPolicy();
  const rule = (
    id: string,
    containerSize: ContainerSize | null,
    containerType: ContainerType | null,
    direction: TariffDirection = TariffDirection.BOTH,
  ) => ({ id, serviceTypeId: 'storage', containerSize, containerType, direction }) as TariffRule;

  it('rejects unrelated size/type rules instead of picking the first service rule', () => {
    expect(
      policy.findMatchingRule([rule('20dry', 'SIZE_20', 'DRY')], 'storage', 'SIZE_40', 'REEFER', TariffDirection.IMPORT),
    ).toBeNull();
  });

  it('resolves exact then size then generic independent of array order', () => {
    const rules = [
      rule('generic', null, null),
      rule('size', 'SIZE_40', null),
      rule('exact', 'SIZE_40', 'REEFER'),
    ];
    expect(policy.findMatchingRule(rules, 'storage', 'SIZE_40', 'REEFER', TariffDirection.IMPORT)?.id).toBe('exact');
    expect(policy.findMatchingRule(rules, 'storage', 'SIZE_40', 'DRY', TariffDirection.IMPORT)?.id).toBe('size');
    expect(policy.findMatchingRule(rules, 'storage', 'SIZE_20', 'DRY', TariffDirection.IMPORT)?.id).toBe('generic');
  });

  it('filters out rules with a non-matching direction', () => {
    const rules = [
      rule('export-only', null, null, TariffDirection.EXPORT),
      rule('import-only', null, null, TariffDirection.IMPORT),
    ];
    expect(policy.findMatchingRule(rules, 'storage', null, null, TariffDirection.IMPORT)?.id).toBe('import-only');
    expect(policy.findMatchingRule(rules, 'storage', null, null, TariffDirection.EXPORT)?.id).toBe('export-only');
  });

  it('BOTH direction rules match any visitor direction', () => {
    const rules = [rule('both', null, null, TariffDirection.BOTH)];
    expect(policy.findMatchingRule(rules, 'storage', null, null, TariffDirection.IMPORT)?.id).toBe('both');
    expect(policy.findMatchingRule(rules, 'storage', null, null, TariffDirection.EXPORT)?.id).toBe('both');
  });
});
