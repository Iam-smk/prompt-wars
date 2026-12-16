import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

function localApiPlugin(): Plugin {
  const mountEndpoint = (
    server: import('vite').ViteDevServer,
    route: string,
    modulePath: string
  ) => {
    server.middlewares.use(route, async (req: IncomingMessage, res: ServerResponse) => {
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const rawBody = Buffer.concat(chunks).toString('utf8');
        let parsedBody: unknown = {};
        if (rawBody) {
          try {
            parsedBody = JSON.parse(rawBody);
          } catch {
            parsedBody = {};
          }
        }

        const mod = await server.ssrLoadModule(modulePath);
        const handler = mod.default;

        const mockReq = Object.assign(req, {
          body: parsedBody,
          query: {},
          cookies: {},
        });

        const mockRes = Object.assign(res, {
          status(code: number) {
            res.statusCode = code;
            return mockRes;
          },
          json(data: unknown) {
            if (!res.getHeader('Content-Type')) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
            }
            res.end(JSON.stringify(data));
            return mockRes;
          },
          send(body: unknown) {
            res.end(typeof body === 'string' ? body : JSON.stringify(body));
            return mockRes;
          },
        });

        await handler(mockReq, mockRes);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            ok: false,
            errorCode: 'NETWORK_ERROR',
            errorMessage: err instanceof Error ? err.message : 'Internal API dev middleware error',
          })
        );
      }
    });
  };

  return {
    name: 'prompt-wars-local-api',
    configureServer(server) {
      mountEndpoint(server, '/api/extract-chatgpt', '/api/extract-chatgpt.ts');
      mountEndpoint(server, '/api/results', '/api/results.ts');
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          motion: ['framer-motion', 'lucide-react'],
        },
      },
    },
  },
});
