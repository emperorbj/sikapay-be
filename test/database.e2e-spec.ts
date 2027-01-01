import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Database (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('rejects a duplicate email and rolls everything back', async () => {
    const owner = {
      name: 'Test Owner',
      email: `owner-${Date.now()}@example.com`,
      passwordHash: 'not-a-real-hash',
      role: 'OWNER' as const,
    };

    const createDuplicate = prisma.$transaction(async (tx) => {
      const merchant = await tx.merchant.create({
        data: { businessName: 'Test Shop', users: { create: owner } },
      });
      await tx.user.create({ data: { ...owner, merchantId: merchant.id } });
    });

    await expect(createDuplicate).rejects.toMatchObject({ code: 'P2002' });
    expect(await prisma.user.count({ where: { email: owner.email } })).toBe(0);
  });
});
