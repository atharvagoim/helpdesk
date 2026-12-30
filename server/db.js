import mongoose from 'mongoose';

// Cache the connection promise so warm serverless invocations reuse it.
let connecting = null;

export function connectDb(uri = process.env.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!uri) return Promise.reject(new Error('MONGODB_URI is not set'));
  connecting ||= mongoose
    .connect(uri, { serverSelectionTimeoutMS: 8000 })
    .catch((err) => {
      connecting = null;
      throw err;
    });
  return connecting;
}
