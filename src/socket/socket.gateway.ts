import { UseGuards } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';

import { AuthService } from '@auth/auth.service';
import { CacheService } from '@cache/cache.service';
import { CreateChatDto } from '@chats/dto/create-chat.dto';
import { ChatTypeEnum } from '@chat-types/chat-types.enum';
import { PrismaService } from '@prisma-client/prisma-client.service';
import { WsException } from '@nestjs/websockets';

import {
  defaultCorsConfig,
  BaseSocketGateway,
  SocketWithSession,
} from './base-socket.gateway';
import { SocketGuard } from './socket.guard';

@WebSocketGateway({ namespace: '/', cors: defaultCorsConfig })
export class SocketGateway extends BaseSocketGateway {
  constructor(
    protected override readonly authService: AuthService,
    protected override readonly cacheService: CacheService,
    private readonly prisma: PrismaService,
  ) {
    super(authService, cacheService);
  }

  afterInit() {
    this.logger.log(`Websocket gateway initialized.`);
    this.setupAuthMiddleware();
  }

  @UseGuards(SocketGuard)
  @SubscribeMessage('message')
  handleMessage(
    @ConnectedSocket() socket: SocketWithSession,
    @MessageBody() _message: any,
  ) {
    const socketSession = socket?.session;
    this.logger.log('Connect session', socketSession);
    console.log(
      `Received message from client: ${socket?.id}.`,
      JSON.stringify(_message, null, 2),
      // _user,
    );
    socket.send('hello world');
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() socket: SocketWithSession) {
    socket.send('pong');
  }

  @UseGuards(SocketGuard)
  @SubscribeMessage('reaction')
  async handleReaction(
    @MessageBody() data: { recipientId: string; emoji?: string; handRaised?: boolean },
    @ConnectedSocket() client: SocketWithSession,
  ) {
    const senderId = client.session?.id;

    this.logger.log(`Reaction from ${senderId} to ${data.recipientId}`);

    // Get all connected sockets
    const recipientSockets = await this.cacheService.get<string[]>({
      key: 'UserSocketClients',
      args: [data.recipientId.toString()],
    });

    if (recipientSockets && Array.isArray(recipientSockets)) {
      for (const socketId of recipientSockets) {
        const targetSocket = this.clients.get(socketId);
        if (targetSocket) {
          const allowedReactions = ['💖', '👍', '🎉', '👏', '😂', '😮', '😢', '🤔', '👎'];
          targetSocket.emit('reaction', {
            emoji: data.emoji && allowedReactions.includes(data.emoji) ? data.emoji : undefined,
            handRaised: typeof data.handRaised === 'boolean' ? data.handRaised : undefined,
          });
        }
      }
    }
  }

  @UseGuards(SocketGuard)
  @SubscribeMessage('call-ended')
  async handleCallEnded(
    @MessageBody() data: { recipientId: string },
    @ConnectedSocket() client: SocketWithSession,
  ) {
    const senderId = client.session?.id;

    const sender = Number(senderId);
    const recipient = Number(data?.recipientId);
    if (
      !Number.isSafeInteger(sender) ||
      sender <= 0 ||
      !Number.isSafeInteger(recipient) ||
      recipient <= 0 ||
      sender === recipient
    ) {
      throw new WsException('Invalid call participants');
    }
    const session = await this.prisma.readingSession.findFirst({
      where: {
        sessionStatus: 'approved',
        deletedAt: null,
        startedAt: { lte: new Date(Date.now() + 30 * 60 * 1000) },
        endedAt: { gte: new Date() },
        OR: [
          { readerId: sender, humanBookId: recipient },
          { readerId: recipient, humanBookId: sender },
        ],
      },
      select: { id: true },
    });
    if (!session) {
      throw new WsException('Not an active call participant');
    }

    this.logger.log(`Call ended from ${senderId} to ${data.recipientId}`);

    const recipientSockets = await this.cacheService.get<string[]>({
      key: 'UserSocketClients',
      args: [data.recipientId.toString()],
    });

    if (recipientSockets && Array.isArray(recipientSockets)) {
      for (const socketId of recipientSockets) {
        const targetSocket = this.clients.get(socketId);
        if (targetSocket) {
          targetSocket.emit('call-ended');
        }
      }
    }
  }

  @UseGuards(SocketGuard)
  @SubscribeMessage('chat-in-call:send')
  async handleMeetingMessage(
    @MessageBody() message: CreateChatDto,
    @ConnectedSocket() client: SocketWithSession,
  ) {
    const userId = client.session?.id as string;

    this.logger.log(
      `Message from ${userId} to ${message.recipientId} in Agora channel`,
    );

    const payload = {
      from: userId,
      to: message.recipientId,
      content: message.message,
      chatType: ChatTypeEnum[message.chatType?.id || 0],
      timestamp: new Date().toISOString(),
    };

    // broadcast to everyone in the same room
    const recipientSockets = await this.cacheService.get<string[]>({
      key: 'UserSocketClients',
      args: [message.recipientId.toString()],
    });

    if (recipientSockets && Array.isArray(recipientSockets)) {
      for (const recipientId of recipientSockets) {
        const recipientClient = this.clients.get(recipientId);
        if (recipientClient) {
          recipientClient.emit('chat-in-call:receive', payload);
        }
      }
    }
  }

  getClient(clientId: string): Socket | undefined {
    return this.clients?.get(clientId);
  }

  getAllClients() {
    return this.clients;
  }
}
