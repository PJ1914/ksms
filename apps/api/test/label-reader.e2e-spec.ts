import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AccessTokenService } from '../src/common/auth/access-token.service';
import { RolePermissionService } from '../src/common/auth/role-permission.service';
import { PrismaMock, createPrismaMock, createTestApp, ids } from './test-app';

const claims = { sub: ids.user, sid: ids.session, org: ids.org, v: 0 };
const okSession = () => ({
  userId: ids.user,
  organizationId: ids.org,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 3_600_000),
  createdAt: new Date(Date.now() - 3_600_000),
  user: { isActive: true, tokenVersion: 0 },
});
const okMember = () => ({
  id: ids.member,
  roleId: ids.role,
  status: 'ACTIVE',
  branches: [{ branchId: ids.branch }],
});
const roleWith = (keys: string[]) => ({
  name: 'Custom',
  isSystem: false,
  permissions: keys.map((key) => ({ permission: { key } })),
});

/** POST /label-read touches no shop data; these check who may call it (it costs money per call). */
describe('Label reader (e2e, database mocked)', () => {
  let app: INestApplication;
  let prisma: PrismaMock;
  let tokens: AccessTokenService;
  const realFetch = global.fetch;

  beforeAll(async () => {
    prisma = createPrismaMock();
    app = await createTestApp(prisma);
    tokens = app.get(AccessTokenService);
  });
  afterAll(async () => {
    global.fetch = realFetch;
    await app.close();
  });
  beforeEach(() => {
    jest.resetAllMocks();
    app.get(RolePermissionService).invalidate();
    prisma.userSession.findUnique.mockResolvedValue(okSession());
    prisma.organizationMember.findUnique.mockResolvedValue(okMember());
  });

  const post = async () =>
    request(app.getHttpServer())
      .post('/api/v1/label-read')
      .set('Authorization', `Bearer ${await tokens.sign(claims)}`)
      .attach('photo', Buffer.from('fake-jpeg'), {
        filename: 'label.jpg',
        contentType: 'image/jpeg',
      });

  it('rejects a caller without a token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/label-read')
      .attach('photo', Buffer.from('x'), { filename: 'l.jpg', contentType: 'image/jpeg' })
      .expect(401);
  });

  it('rejects a member without product.read', async () => {
    prisma.role.findUnique.mockResolvedValue(roleWith(['sale.create']));
    const res = await post();
    expect(res.status).toBe(403);
  });

  it('answers 503 LABEL_READER_OFF when no Gemini key is set, without calling out', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    prisma.role.findUnique.mockResolvedValue(roleWith(['product.read']));
    const res = await post();
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('LABEL_READER_OFF');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
