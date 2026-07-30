/**
 * 捉红三 - 本地传输实现
 * 单机版：客户端和服务端在同一进程，通过内存直接通信
 */

import type { ClientMessage, ServerMessage } from '../../shared/protocol';
import type { ITransport } from './transport';

/** 带目标座位的内部消息 */
interface TargetedMessage {
  _targetSeat?: number;
}

export class LocalTransport implements ITransport {
  private clientHandlers: ((message: ServerMessage) => void)[] = [];
  private globalServerHandler: ((seatIndex: number, message: ClientMessage) => void) | null = null;
  private localSeatIndex = 0;

  sendToServer(message: ClientMessage): void {
    if (this.globalServerHandler) {
      const handler = this.globalServerHandler;
      setTimeout(() => handler(this.localSeatIndex, message), 0);
    }
  }

  sendToClient(seatIndex: number, message: ServerMessage): void {
    // 标记目标座位
    (message as any as TargetedMessage)._targetSeat = seatIndex;

    for (const handler of this.clientHandlers) {
      const h = handler;
      // 只发给目标座位 = 本地座位的消息
      if ((message as any as TargetedMessage)._targetSeat === this.localSeatIndex) {
        setTimeout(() => h(message), 0);
      }
    }
  }

  broadcast(message: ServerMessage): void {
    // 广播：发给所有处理器
    for (const handler of this.clientHandlers) {
      const h = handler;
      setTimeout(() => h(message), 0);
    }
  }

  onClientMessage(handler: (seatIndex: number, message: ClientMessage) => void): void {
    this.globalServerHandler = handler;
  }

  onServerMessage(handler: (message: ServerMessage) => void): void {
    this.clientHandlers.push(handler);
  }

  setLocalSeat(seatIndex: number): void {
    this.localSeatIndex = seatIndex;
  }

  close(): void {
    this.clientHandlers = [];
    this.globalServerHandler = null;
  }
}
