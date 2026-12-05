import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@crevo/shared';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('returns a response that matches the shared contract', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    const body = moduleRef.get(HealthController).check();
    expect(healthResponseSchema.parse(body).status).toBe('ok');
  });
});
