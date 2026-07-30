/**
 * 捉红三 - 传输层抽象接口
 * 单机版用 LocalTransport，联网版替换为 WebSocketTransport
 */

import type { ClientMessage, ServerMessage } from '../../shared/protocol';

/** 传输层连接接口 */
export interface ITransport {
  /** 发送客户端消息到服务端 */
  sendToServer(message: ClientMessage): void;

  /** 发送服务端消息到指定客户端 */
  sendToClient(seatIndex: number, message: ServerMessage): void;

  /** 广播服务端消息到所有客户端 */
  broadcast(message: ServerMessage): void;

  /** 注册客户端消息接收回调 */
  onClientMessage(handler: (seatIndex: number, message: ClientMessage) => void): void;

  /** 注册服务端消息接收回调（仅用于单机版客户端） */
  onServerMessage(handler: (message: ServerMessage) => void): void;

  /** 关闭连接 */
  close(): void;
}

/** 传输层工厂（用于解耦单机/联网模式） */
export interface ITransportFactory {
  create(): ITransport;
}
