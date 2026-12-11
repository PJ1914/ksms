import type { Env } from '../../config/env';
import { cleanFields, cleanMoney } from './label-fields';
import { LabelReaderService, type UploadedPhoto } from './label-reader.service';

const photo: UploadedPhoto = {
  buffer: Buffer.from('jpeg-bytes'),
  mimetype: 'image/jpeg',
  size: 10,
};
const env = (key?: string) =>
  ({ GEMINI_API_KEY: key, GEMINI_MODEL: 'gemini-test-model' }) as unknown as Env;

const geminiAnswer = (fields: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }] } }] }),
});

describe('LabelReaderService', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('answers 503 and calls nobody when no key is set', async () => {
    const s = new LabelReaderService(env());
    expect(s.status()).toEqual({ enabled: false });
    await expect(s.read(photo)).rejects.toMatchObject({ code: 'LABEL_READER_OFF' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a missing photo or a file that is not an image', async () => {
    const s = new LabelReaderService(env('k'.repeat(30)));
    await expect(s.read(undefined)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(s.read({ ...photo, mimetype: 'application/pdf' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the photo with the key in a header and returns checked fields', async () => {
    fetchMock.mockResolvedValue(
      geminiAnswer({
        batch: '6t 00126',
        expiry: '3/2028',
        made: '04/2026',
        mrp: '₹16.58',
        packSize: '10',
      }),
    );
    const s = new LabelReaderService(env('k'.repeat(30)));
    await expect(s.read(photo)).resolves.toEqual({
      batch: '6T00126',
      expiry: '03/2028',
      made: '04/2026',
      mrp: '16.58',
      packSize: '10',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/gemini-test-model:generateContent');
    expect(url).not.toContain('key=');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k'.repeat(30));
    const body = JSON.parse(init.body as string);
    expect(body.contents[0].parts[0].inline_data).toEqual({
      mime_type: 'image/jpeg',
      data: Buffer.from('jpeg-bytes').toString('base64'),
    });
  });

  it('answers 502 when Gemini fails or cannot be reached', async () => {
    const s = new LabelReaderService(env('k'.repeat(30)));
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) });
    await expect(s.read(photo)).rejects.toMatchObject({ code: 'LABEL_READER_FAILED' });
    fetchMock.mockRejectedValue(new Error('network down'));
    await expect(s.read(photo)).rejects.toMatchObject({ code: 'LABEL_READER_FAILED' });
  });

  it('returns empty fields when the answer is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'sorry' }] } }] }),
    });
    const s = new LabelReaderService(env('k'.repeat(30)));
    await expect(s.read(photo)).resolves.toEqual({
      batch: null,
      expiry: null,
      made: null,
      mrp: null,
      packSize: null,
    });
  });
});

describe('cleanFields', () => {
  it('drops malformed or invented values', () => {
    expect(
      cleanFields({
        batch: 'BATCH',
        expiry: '13/2027',
        made: 'APR 2026',
        mrp: '-5',
        packSize: '0',
      }),
    ).toEqual({ batch: null, expiry: null, made: null, mrp: null, packSize: null });
    expect(cleanFields('not an object').batch).toBeNull();
  });

  it('keeps money as an exact decimal string', () => {
    expect(cleanMoney('Rs. 1,119.5')).toBe('1119.50');
    expect(cleanMoney('0.10')).toBe('0.10');
    expect(cleanMoney('12.345')).toBeNull();
  });
});
