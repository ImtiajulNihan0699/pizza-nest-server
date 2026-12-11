import { MongoClient } from 'mongodb';

let client;
let db;

// Connect once when the server starts.
export async function connectToMongoDB() {
  try {
    client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    db = client.db('pizzanest_app_db');
    console.log('You successfully connected to MongoDB!');
    return db;
  } catch (err) {
    console.dir(err);
    throw err;
  }
}

// Used by the route files to reach the database after it is connected.
export function getDB() {
  if (!db) {
    throw new Error('Database not connected yet. Call connectToMongoDB() first.');
  }
  return db;
}
