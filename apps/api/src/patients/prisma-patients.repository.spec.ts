import { SortField, SortOrder } from '@pms/contracts';
import { orderFor, searchWhere } from './prisma-patients.repository.js';

describe('orderFor', () => {
  // Without the id tie-breaker, rows with equal sort keys could swap between pages.
  it.each(
    Object.values(SortField).flatMap((field) =>
      Object.values(SortOrder).map((order) => [field, order] as const),
    ),
  )('sortBy=%s %s ends with id in the same direction', (field, order) => {
    expect(orderFor(field, order).at(-1)).toEqual({ id: order });
  });
});

describe('searchWhere', () => {
  const phoneArm = (term: string) =>
    (searchWhere(term)[0]?.OR ?? []).some((arm) => 'phoneNumber' in arm);

  it.each(['555-0103', '(415)', '+1415'])('a phone-like term (%s) also matches phones', (term) => {
    expect(phoneArm(term)).toBe(true);
  });

  it.each(['ada.1990', 'grace2', '+1'])('%s does not match phones', (term) => {
    expect(phoneArm(term)).toBe(false);
  });

  it('ANDs the terms: one condition per term', () => {
    expect(searchWhere('ada lovelace')).toHaveLength(2);
  });
});
