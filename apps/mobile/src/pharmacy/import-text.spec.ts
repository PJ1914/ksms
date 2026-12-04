import { parseMedicineList } from './import-text';

describe('parseMedicineList', () => {
  it('reads a pasted sheet with a header row, in any column order', () => {
    const text = [
      'Brand\tSalt\tForm\tPack\tSchedule\tGST',
      'Crocin 650\tParacetamol\tTablet\t15\tOTC\t12%',
      'Azithral 500\tAzithromycin\ttab\t5\tH\t5',
      'Benadryl\tDiphenhydramine\tSyrup\t\t\t',
    ].join('\n');
    const r = parseMedicineList(text);
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      {
        name: 'Crocin 650',
        genericName: 'Paracetamol',
        form: 'TABLET',
        packQuantity: 15,
        schedule: 'NONE',
        gstRatePercent: '12',
      },
      {
        name: 'Azithral 500',
        genericName: 'Azithromycin',
        form: 'TABLET',
        packQuantity: 5,
        schedule: 'H',
        gstRatePercent: '5',
      },
      { name: 'Benadryl', genericName: 'Diphenhydramine', form: 'SYRUP' },
    ]);
  });

  it('works without a header (name, salt, strength, form, pack...) and with quoted commas', () => {
    const r = parseMedicineList('"Dolo, 650",Paracetamol,650 mg,Tablet,15,Micro Labs');
    expect(r.problems).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      name: 'Dolo, 650',
      genericName: 'Paracetamol',
      strength: '650 mg',
      form: 'TABLET',
      packQuantity: 15,
      manufacturer: 'Micro Labs',
    });
  });

  it('reports each bad line with its line number and keeps the good ones', () => {
    const text = [
      'name,salt,form,schedule,hsn',
      'Good One,Saltone,tablet,H1,3004',
      ',Saltmissing,tablet,,',
      'No Salt,,tablet,,',
      'Bad Form,Saltx,powder,,',
      'Bad Sched,Salty,tablet,Z,',
      'Bad Hsn,Saltz,tablet,,12',
    ].join('\n');
    const r = parseMedicineList(text);
    expect(r.rows.map((x) => x.name)).toEqual(['Good One']);
    expect(r.problems.map((p) => p.line)).toEqual([3, 4, 5, 6, 7]);
  });

  it('ignores a blank paste', () => {
    expect(parseMedicineList('  \n\n')).toEqual({ rows: [], problems: [] });
  });
});
