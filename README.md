# OrderFlow Web

React and TypeScript operations console for the OrderFlow order and inventory services.

## Local development

Requires Node.js 22.12+ (Vite 8 requirement). Copy `.env.example` to `.env.local` when the APIs use non-default addresses, then run:

```sh
npm install
npm run dev
```

The default API URLs are Order Service `http://localhost:8081` and Inventory Service `http://localhost:8082`. The console shows stock, accepts replenishment commands, creates orders with an idempotency key, and refreshes order outcomes every five seconds.

This local MVP has no authentication. Do not expose it or the APIs to an untrusted network.
