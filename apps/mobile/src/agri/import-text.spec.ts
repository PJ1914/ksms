import { parseAgriList, SAMPLE_LIST } from './import-text';

describe('parseAgriList', () => {
  it('reads every row of the sample list', () => {
    const r = parseAgriList(SAMPLE_LIST);
    expect(r.problems).toEqual([]);
    expect(r.rows).toHaveLength(40);
    expect(r.rows[0]).toMatchObject({
      name: 'Urea 45 kg',
      kind: 'FERTILIZER',
      packUnit: 'BAG',
      packQuantity: '45',
      isSubsidised: true,
    });
  });

  it('accepts tab-separated rows in the default column order', () => {
    const r = parseAgriList('Urea\tfertilizer\tkg\tbag\t45');
    expect(r.rows).toEqual([
      { name: 'Urea', kind: 'FERTILIZER', baseUnit: 'KG', packUnit: 'BAG', packQuantity: '45' },
    ]);
  });

  it('says which line is wrong and why', () => {
    const r = parseAgriList('name,kind,crop\nX1,SEED,\nY1,SOAP,');
    expect(r.rows).toEqual([]);
    expect(r.problems.map((p) => p.line)).toEqual([2, 3]);
  });
});
