const stripTrailingSlash = (url: string): string => url.trim().replace(/\/+$/, '');

export const config = {
  apiUrl: stripTrailingSlash(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000'),
  socketUrl: stripTrailingSlash(process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:5000'),
} as const;
