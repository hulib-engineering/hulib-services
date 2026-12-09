import { SocketGateway } from './socket.gateway';

describe('SocketGateway call-ended', () => {
  it('should reject a recipient outside the active reading session', async () => {
    const prisma = {
      readingSession: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const cache = { get: jest.fn() };
    const gateway = new SocketGateway(
      {} as never,
      cache as never,
      prisma as never,
    );
    await expect(
      gateway.handleCallEnded({ recipientId: '20' }, {
        session: { id: 10 },
      } as never),
    ).rejects.toThrow('Not an active call participant');
    expect(cache.get).not.toHaveBeenCalled();
  });
});

describe('SocketGateway reactions', () => {
  it('should forward a reaction and raised hand to the recipient socket', async () => {
    const emit = jest.fn();
    const cache = { get: jest.fn().mockResolvedValue(['recipient-socket']) };
    const gateway = new SocketGateway({} as never, cache as never, {} as never);
    (gateway as unknown as { clients: Map<string, unknown> }).clients.set('recipient-socket', { emit });
    const sender = { session: { id: 10 } } as never;

    await gateway.handleReaction({ recipientId: '20', emoji: '👍' }, sender);
    expect(emit).toHaveBeenCalledWith('reaction', { emoji: '👍', handRaised: undefined });
    await gateway.handleReaction({ recipientId: '20', handRaised: true }, sender);
    expect(emit).toHaveBeenCalledWith('reaction', { emoji: undefined, handRaised: true });
    await gateway.handleReaction({ recipientId: '20', handRaised: false }, sender);
    expect(emit).toHaveBeenCalledWith('reaction', { emoji: undefined, handRaised: false });
  });
});
