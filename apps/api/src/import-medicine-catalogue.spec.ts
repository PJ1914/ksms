import { parseCsv } from './import-medicine-catalogue';

describe('catalogue import CSV parser', () => {
  it('handles quotes, commas, doubled quotes, newlines inside quotes and CRLF', () => {
    const text = 'id,name,desc\r\n1,Dolo 650,"fever, pain"\r\n2,"A ""B""","line1\nline2"\n\n3,C,\n';
    expect([...parseCsv(text)]).toEqual([
      ['id', 'name', 'desc'],
      ['1', 'Dolo 650', 'fever, pain'],
      ['2', 'A "B"', 'line1\nline2'],
      ['3', 'C', ''],
    ]);
  });

  it('keeps a last row without a newline', () => {
    expect([...parseCsv('a,b\n1,2')]).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});
