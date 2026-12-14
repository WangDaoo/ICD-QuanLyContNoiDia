import { FieldEvidenceService } from './field-evidence.service';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';

const actor = {id:'author',icdId:'icd'} as AuthenticatedUser;
const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,0,2,0xff,0xd9]).toString('base64');
function setup(visit: object | null = {id:'v'}) {
  const prisma = {
    containerVisit: {findFirst: jest.fn().mockResolvedValue(visit)},
    fieldEvidence: {upsert: jest.fn().mockImplementation(({create}) => ({id:'e',digest:create.digest}))},
  };
  return { service:new FieldEvidenceService(prisma as unknown as PrismaService), prisma };
}
describe('field evidence', () => {
  it('requires a committed gate-in at the authenticated ICD', async () => {
    const {service,prisma} = setup(null);
    await expect(service.save('gate-in','v',jpeg,actor)).rejects.toMatchObject({status:404});
    expect(prisma.containerVisit.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:'v',icdId:'icd',reception:{isNot:null}}}));
    expect(prisma.fieldEvidence.upsert).not.toHaveBeenCalled();
  });
  it('rejects an invalid image before storing it', async () => {
    const {service,prisma} = setup();
    await expect(service.save('gate-out','v','aGVsbG8=',actor)).rejects.toMatchObject({status:400});
    expect(prisma.fieldEvidence.upsert).not.toHaveBeenCalled();
  });
  it('allows replay of the same image and refuses replacement of a saved image', async () => {
    const {service,prisma} = setup();
    await expect(service.save('gate-out','v',jpeg,actor)).resolves.toEqual({id:'e'});
    expect(prisma.fieldEvidence.upsert.mock.calls[0][0].update).toEqual({});
    prisma.fieldEvidence.upsert.mockResolvedValueOnce({id:'e',digest:'different'});
    await expect(service.save('gate-out','v',jpeg,actor)).rejects.toMatchObject({status:409});
  });
});
