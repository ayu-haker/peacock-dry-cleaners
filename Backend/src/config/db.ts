import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from './env';

let memoryServer: { stop: () => Promise<boolean> } | null = null;

/**
 * Single Mongoose connection for the whole process, bounded pool.
 * Never call mongoose.connect() per-request — see AGENTS.md §11.
 */
export async function connectDb(): Promise<void> {
  mongoose.set('strictQuery', true);

  let uri = env.mongodbUri;
  if (process.env.USE_EMBEDDED_MONGO === 'true') {
    const dbPath = path.resolve(process.cwd(), 'data', 'mongo');
    fs.mkdirSync(dbPath, { recursive: true });
    const modName = 'mongodb-memory-server';
    const { MongoMemoryServer } = (await import(modName)) as {
      MongoMemoryServer: {
        create: (opts: { instance: { dbPath: string; storageEngine: string } }) => Promise<{
          getUri: (dbName: string) => string;
          stop: () => Promise<boolean>;
        }>;
      };
    };
    const mongod = await MongoMemoryServer.create({
      instance: {
        dbPath,
        storageEngine: 'wiredTiger',
      },
    });
    memoryServer = mongod;
    uri = mongod.getUri('peacock_dry_cleaning');
    // eslint-disable-next-line no-console
    console.log(`[db] started embedded MongoDB at ${dbPath}`);
  }

  await mongoose.connect(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
  });

  // eslint-disable-next-line no-console
  console.log(`[db] connected to MongoDB (pool: 2-20)`);
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
