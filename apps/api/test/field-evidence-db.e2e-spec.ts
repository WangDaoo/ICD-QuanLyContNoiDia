import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';
import { PermissionsGuard } from '../src/modules/auth/guards/permissions.guard';
import { FieldEvidenceController } from '../src/modules/containers/field-evidence.controller';
import { FieldEvidenceService } from '../src/modules/containers/field-evidence.service';
import { assertE2EDatabase } from './helpers/assert-e2e-database';

const isolated = process.env.MYSQL_HOST === '127.0.0.1' && process.env.MYSQL_PORT === '3310' &&
  /^icd_p2_[a-f0-9]+_e2e$/.test(process.env.MYSQL_DATABASE ?? '');
const pixel = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA4KCw0LCQ4NDA0QDw4RFiQXFhQUFiwgIRokNC43NjMuMjI6QVNGOj1OPjIySGJJTlZYXV5dOEVmbWVabFNbXVn/2wBDAQ8QEBYTFioXFypZOzI7WVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVn/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAL/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIAMGf/Z', 'base64');
// Two valid JPEG comment segments exercise a payload larger than 100 KiB.
const comment = Buffer.concat([Buffer.from([0xff,0xfe,0xf0,0x02]),Buffer.alloc(0xf000,0x20)]);
const jpeg = Buffer.concat([pixel.subarray(0,2),comment,comment,pixel.subarray(2)]).toString('base64');

(isolated ? describe : describe.skip)('field evidence HTTP round trip on isolated MySQL', () => {
  let app: INestApplication;
  let db: PrismaService;
  let visitId: string;
  let inspectionId: string;
  let bookingId: string;
  let actorId: string;

  beforeAll(async () => {
    db = new PrismaService(new ConfigService({...process.env,MYSQL_CONNECTION_LIMIT:'4'}));
    await db.$connect();
    await assertE2EDatabase(db);
    const token = randomUUID().slice(0,8);
    const actor = async (label:string) => {
      const site = await db.icdSite.create({data:{code:'F19-'+label+'-'+token,name:'Evidence fixture '+label}});
      const user = await db.user.create({data:{icdId:site.id,email:label+token+'@example.invalid',name:label,passwordHash:'fixture'}});
      return {id:user.id,icdId:site.id,roleCodes:['GATE_STAFF'],permissionCodes:['gate_in.create','gate_pass.use','yard.inspect','yard.booking','container.read']};
    };
    const local = await actor('A'), foreign = await actor('B');
    actorId = local.id;
    const visit = await db.containerVisit.create({data:{
      icd:{connect:{id:local.icdId}},state:'EXITED',gateInAt:new Date(),gateOutAt:new Date(),
      container:{create:{containerNumber:'TSTU'+String(Math.floor(1000000+Math.random()*8999999)),isoCode:'22G1',size:'SIZE_20',type:'DRY'}},
    }});
    visitId = visit.id;
    await db.containerReception.create({data:{containerVisitId:visitId,actualSeal:'FIXTURE',receivedById:actorId}});
    inspectionId = (await db.containerInspection.create({data:{containerVisitId:visitId,inspectionType:'SEAL_CHECK',status:'COMPLETED',result:'PASS',createdById:actorId}})).id;
    bookingId = (await db.inYardBooking.create({data:{containerVisitId:visitId,bookingType:'STRIPPING',status:'COMPLETED',scheduledAt:new Date(),createdById:actorId}})).id;

    const module = await Test.createTestingModule({controllers:[FieldEvidenceController],providers:[FieldEvidenceService,{provide:PrismaService,useValue:db}]}).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true}));
    app.use((req:{user?:object;headers:Record<string,string>},_res:unknown,next:()=>void) => {
      req.user = req.headers['x-fixture-site'] === 'B' ? foreign : local;
      next();
    });
    app.useGlobalGuards(new PermissionsGuard(app.get(Reflector)));
    await app.init();
  });

  afterAll(async () => {if (app) await app.close(); else await db?.$disconnect();});

  it('persists each workflow image once, replays the same receipt and restricts reads/writes to the visit ICD', async () => {
    const api = request(app.getHttpServer());
    const targets = {'gate-in':visitId,'gate-out':visitId,inspection:inspectionId,stripping:bookingId};
    for (const [kind,target] of Object.entries(targets)) {
      const path = '/field-evidence/'+kind+'/'+target;
      const upload = () => api.post(path).field('jpeg',jpeg).expect(201);
      const [first,replay] = await Promise.all([upload(),upload()]);
      expect(first.body.id).toBeTruthy();
      expect(replay.body.id).toBe(first.body.id);
      const photo = await api.get('/field-evidence/'+first.body.id).expect(200);
      expect(photo.body.jpeg === jpeg).toBe(true);
      expect(photo.headers['cache-control']).toContain('no-store');
      await api.get('/field-evidence/'+first.body.id).set('x-fixture-site','B').expect(404);
      await api.post(path).set('x-fixture-site','B').field('jpeg',jpeg).expect(404);
      await api.post(path).field('jpeg',pixel.toString('base64')).expect(409);
    }
    const listed = await api.get('/field-evidence/visits/'+visitId).expect(200);
    expect(listed.body).toHaveLength(4);
    expect(await db.fieldEvidence.count({where:{visitId,actorId}})).toBe(4);
    const foreignList = await api.get('/field-evidence/visits/'+visitId).set('x-fixture-site','B').expect(200);
    expect(foreignList.body).toEqual([]);
  });
});
