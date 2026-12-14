import { TransportHandoverReviewService } from './transport-handover-review.service';

it('requires warehouse receipt evidence to close a dispute even after a failed delivery', async () => {
  const tx = {
    transportHandover: {
      findUnique: jest.fn().mockResolvedValue({
        status: 'DISPUTED',
        containerVisit: { icdId: 'site', state: 'EXITED' },
        partnerApiClient: { status: 'ACTIVE' },
        warehouse: { active: true },
        confirmations: [],
      }),
    },
  };
  const review = new TransportHandoverReviewService();
  await expect(review.assertWithTx(tx as never, 'handover', 'site')).rejects.toThrow(/biên nhận/);
});
