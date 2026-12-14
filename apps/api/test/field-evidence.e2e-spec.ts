import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../src/modules/auth/guards/permissions.guard';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { FieldEvidenceController } from '../src/modules/containers/field-evidence.controller';
import { FieldEvidenceService, MAX_JPEG_BASE64 } from '../src/modules/containers/field-evidence.service';

describe('field evidence upload transport', () => {
  const id = '7840910f-97e3-4776-8953-01a29596ac10';
  const save = jest.fn().mockResolvedValue({id});
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [FieldEvidenceController],
      providers: [{provide: FieldEvidenceService, useValue:{save}}],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true}));
    // Simulate an authenticated actor without a database or external identity service.
    app.use((req: {user?: object; headers: Record<string,string>}, _res: unknown, next: () => void) => {
      req.user = {id:'u',icdId:'i',roleCodes:['GATE_STAFF'],permissionCodes:req.headers['x-test-read-only'] ? ['container.read'] : ['gate_in.create','yard.inspect']};
      next();
    });
    app.useGlobalGuards(new PermissionsGuard(app.get(Reflector)));
    await app.init();
  });
  afterAll(async () => {await app.close();});
  it('accepts multipart evidence larger than the default JSON limit', async () => {
    const jpeg = Buffer.alloc(150 * 1024, 0xab).toString('base64');
    await request(app.getHttpServer()).post('/field-evidence/gate-in/'+id).field('jpeg', jpeg).expect(201);
    expect(save).toHaveBeenCalledWith('gate-in',id,jpeg,expect.objectContaining({icdId:'i'}));
  });
  it('requires the workflow permission before accepting a photo', async () => {
    save.mockClear();
    await request(app.getHttpServer()).post('/field-evidence/gate-in/'+id).set('x-test-read-only','1').field('jpeg','aGVsbG8=').expect(403);
    expect(save).not.toHaveBeenCalled();
  });
  it('rejects oversized multipart evidence before reaching storage', async () => {
    save.mockClear();
    await request(app.getHttpServer()).post('/field-evidence/inspection/'+id).field('jpeg','A'.repeat(MAX_JPEG_BASE64 + 4)).expect(400);
    expect(save).not.toHaveBeenCalled();
  });
});
