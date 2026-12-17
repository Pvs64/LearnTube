import mongoose from "mongoose";
import { logger } from "../lib/logger";

export async function connectToDatabase(mongoUri: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  mongoose.set("strictQuery", true);
  const conn = await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10_000
  });

  logger.info("Connected to MongoDB", {
    host: conn.connection.host,
    name: conn.connection.name
  });

  return conn;
}

export async function disconnectFromDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseConnectionState(): "connected" | "connecting" | "disconnected" {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    default:
      return "disconnected";
  }
}
