import { io, type Socket } from 'socket.io-client';
import { config } from './config';

let socketInstance: Socket | null = null;

export const getSocket = (): Socket => {
  if (!socketInstance) {
    socketInstance = io(config.socketUrl, {
      autoConnect: false,
      withCredentials: true,
    });
  }
  return socketInstance;
};
