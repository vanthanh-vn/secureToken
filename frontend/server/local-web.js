import { createServer } from "vite";

export async function startWeb() {
  const server = await createServer();
  try { await server.listen(); }
  catch (error) { await server.close(); throw error; }
  return server;
}
